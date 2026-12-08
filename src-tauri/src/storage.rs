use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;

use rusqlite::{Connection, OptionalExtension, TransactionBehavior, params};

use crate::http::{request_url, validate_sizes};
use crate::models::{
    AppError, BodyMode, RequestDraft, SaveRequest, SavedRequest, Summary, sensitive_header,
};

#[cfg(test)]
mod tests;

#[derive(Clone)]
pub struct Storage {
    path: PathBuf,
}

impl Storage {
    pub fn new(directory: &Path) -> Self {
        Self {
            path: directory.join("requests.sqlite3"),
        }
    }

    fn connection(&self) -> Result<Connection, AppError> {
        if let Some(directory) = self.path.parent() {
            fs::create_dir_all(directory).map_err(|_| storage_error())?;
        }
        let mut connection = Connection::open(&self.path).map_err(map_sql_error)?;
        connection
            .busy_timeout(Duration::from_secs(2))
            .map_err(map_sql_error)?;
        let version: u32 = connection
            .pragma_query_value(None, "user_version", |row| row.get(0))
            .map_err(map_sql_error)?;
        if version == 0 {
            let transaction = connection
                .transaction_with_behavior(TransactionBehavior::Immediate)
                .map_err(map_sql_error)?;
            let current: u32 = transaction
                .pragma_query_value(None, "user_version", |row| row.get(0))
                .map_err(map_sql_error)?;
            match current {
                0 => transaction
                    .execute_batch(
                        "CREATE TABLE saved_requests (
                            id INTEGER PRIMARY KEY AUTOINCREMENT,
                            name TEXT NOT NULL,
                            template TEXT NOT NULL CHECK (json_valid(template)),
                            updated_at INTEGER NOT NULL
                        );
                        PRAGMA user_version = 1;",
                    )
                    .map_err(map_sql_error)?,
                1 => {}
                _ => return Err(unsupported_schema()),
            }
            transaction.commit().map_err(map_sql_error)?;
        } else if version != 1 {
            return Err(unsupported_schema());
        }
        Ok(connection)
    }

    pub fn list(&self) -> Result<Vec<Summary>, AppError> {
        let connection = self.connection()?;
        let mut statement = connection
            .prepare(
                "SELECT id, name, json_extract(template, '$.method') FROM saved_requests
                 ORDER BY updated_at DESC, name COLLATE NOCASE, id DESC",
            )
            .map_err(map_sql_error)?;
        let rows = statement
            .query_map([], |row| {
                Ok((row.get(0)?, row.get(1)?, row.get::<_, String>(2)?))
            })
            .map_err(map_sql_error)?;
        rows.map(|row| {
            let (id, name, method) = row.map_err(map_sql_error)?;
            let method = serde_json::from_value(serde_json::Value::String(method))
                .map_err(|_| invalid_template())?;
            Ok(Summary { id, name, method })
        })
        .collect()
    }

    pub fn get(&self, id: i64) -> Result<SavedRequest, AppError> {
        let connection = self.connection()?;
        let (name, template): (String, String) = connection
            .query_row(
                "SELECT name, template FROM saved_requests WHERE id = ?1",
                [id],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .optional()
            .map_err(map_sql_error)?
            .ok_or_else(missing)?;
        let mut request: RequestDraft =
            serde_json::from_str(&template).map_err(|_| invalid_template())?;
        strip_session_headers(&mut request);
        Ok(SavedRequest { id, name, request })
    }

    pub fn save(&self, input: SaveRequest) -> Result<i64, AppError> {
        let SaveRequest {
            id,
            name,
            mut request,
        } = input;
        let name = name.trim();
        if name.is_empty() || name.chars().count() > 120 {
            return Err(AppError::invalid(
                "name",
                "Enter a name between 1 and 120 characters.",
            ));
        }
        request.url = request.url.trim().to_owned();
        validate_sizes(&request)?;
        request_url(&request)?;
        if !request.has_body() {
            request.body_mode = BodyMode::None;
            request.body.clear();
        }
        strip_session_headers(&mut request);
        let template = serde_json::to_string(&request).map_err(|_| invalid_template())?;
        let connection = self.connection()?;
        if let Some(id) = id {
            let count = connection
                .execute(
                    "UPDATE saved_requests SET name = ?1, template = ?2, updated_at = unixepoch()
                     WHERE id = ?3",
                    params![name, template, id],
                )
                .map_err(map_sql_error)?;
            if count == 0 {
                return Err(missing());
            }
            Ok(id)
        } else {
            connection
                .execute(
                    "INSERT INTO saved_requests (name, template, updated_at)
                     VALUES (?1, ?2, unixepoch())",
                    params![name, template],
                )
                .map_err(map_sql_error)?;
            Ok(connection.last_insert_rowid())
        }
    }

    pub fn delete(&self, id: i64) -> Result<(), AppError> {
        let count = self
            .connection()?
            .execute("DELETE FROM saved_requests WHERE id = ?1", [id])
            .map_err(map_sql_error)?;
        if count == 0 {
            return Err(missing());
        }
        Ok(())
    }
}

fn strip_session_headers(draft: &mut RequestDraft) {
    for row in &mut draft.headers {
        if row.session_only || sensitive_header(&row.name) {
            row.session_only = true;
            row.value.clear();
        }
    }
}

fn storage_error() -> AppError {
    AppError::new(
        "STORAGE_FAILED",
        "Could not access the local library. Check available disk space and folder permissions, then try again.",
    )
}

fn map_sql_error(error: rusqlite::Error) -> AppError {
    match error.sqlite_error_code() {
        Some(rusqlite::ErrorCode::NotADatabase | rusqlite::ErrorCode::DatabaseCorrupt) => {
            AppError::new(
                "STORAGE_FAILED",
                "The local library is unreadable. Keep a copy of the database before attempting recovery.",
            )
        }
        Some(rusqlite::ErrorCode::DatabaseBusy | rusqlite::ErrorCode::DatabaseLocked) => {
            AppError::new(
                "STORAGE_FAILED",
                "The local library is busy. Try again in a moment.",
            )
        }
        _ => storage_error(),
    }
}

fn unsupported_schema() -> AppError {
    AppError::new(
        "STORAGE_FAILED",
        "This library uses an unsupported schema. Open it with a compatible version of API Client.",
    )
}

fn invalid_template() -> AppError {
    AppError::new(
        "STORAGE_FAILED",
        "A saved template could not be read. Keep the database before attempting recovery.",
    )
}

fn missing() -> AppError {
    AppError::new("NOT_FOUND", "This saved request no longer exists.")
}
