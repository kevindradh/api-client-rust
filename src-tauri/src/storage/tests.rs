use super::*;
use tempfile::tempdir;

const MARKER: &str = "secret-value-never-on-disk";

fn sample() -> SaveRequest {
    serde_json::from_value(serde_json::json!({
        "id": null,
        "name": " Create item ",
        "request": {
            "method": "POST",
            "url": "http://127.0.0.1:3000/items",
            "query": [
                {"name": "q", "value": "one", "enabled": true},
                {"name": "q", "value": "two", "enabled": false}
            ],
            "headers": [
                {"name": "Accept", "value": "application/json", "sessionOnly": false, "enabled": true},
                {"name": "aUtHoRiZaTiOn", "value": MARKER, "sessionOnly": false, "enabled": true},
                {"name": "X-Secret", "value": MARKER, "sessionOnly": true, "enabled": false}
            ],
            "bodyMode": "json",
            "body": "{\"item\":1}"
        }
    })).unwrap()
}

#[test]
fn crud_survives_reopening_without_storing_session_values() {
    let directory = tempdir().unwrap();
    let id = Storage::new(directory.path()).save(sample()).unwrap();
    let storage = Storage::new(directory.path());
    let list = storage.list().unwrap();
    assert_eq!(list.len(), 1);
    assert_eq!(list[0].name, "Create item");
    let saved = storage.get(id).unwrap();
    assert_eq!(saved.request.query[1].value, "two");
    assert_eq!(saved.request.body, r#"{"item":1}"#);
    assert_eq!(saved.request.headers[0].value, "application/json");
    assert!(
        saved.request.headers[1..]
            .iter()
            .all(|row| row.session_only && row.value.is_empty())
    );
    for file in fs::read_dir(directory.path()).unwrap() {
        let bytes = fs::read(file.unwrap().path()).unwrap();
        assert!(
            !bytes
                .windows(MARKER.len())
                .any(|window| window == MARKER.as_bytes())
        );
    }
    let mut update = sample();
    update.id = Some(id);
    update.name = "Updated item".into();
    assert_eq!(storage.save(update).unwrap(), id);
    assert_eq!(
        Storage::new(directory.path()).get(id).unwrap().name,
        "Updated item"
    );
    storage.delete(id).unwrap();
    assert!(storage.list().unwrap().is_empty());
    assert_eq!(storage.get(id).err().unwrap().code, "NOT_FOUND");
    let next_id = storage.save(sample()).unwrap();
    assert_ne!(id, next_id);
    let mut stale = sample();
    stale.id = Some(id);
    assert_eq!(storage.save(stale).unwrap_err().code, "NOT_FOUND");
}

#[test]
fn preserves_unknown_schema_and_corrupt_file() {
    let directory = tempdir().unwrap();
    let storage = Storage::new(directory.path());
    Connection::open(&storage.path)
        .unwrap()
        .execute_batch("PRAGMA user_version = 20")
        .unwrap();
    assert_eq!(storage.save(sample()).unwrap_err().code, "STORAGE_FAILED");
    let version: u32 = Connection::open(&storage.path)
        .unwrap()
        .pragma_query_value(None, "user_version", |row| row.get(0))
        .unwrap();
    assert_eq!(version, 20);
    fs::write(&storage.path, b"not a database").unwrap();
    assert_eq!(storage.list().err().unwrap().code, "STORAGE_FAILED");
    assert_eq!(fs::read(&storage.path).unwrap(), b"not a database");
}

#[test]
fn failed_write_leaves_original_template() {
    let directory = tempdir().unwrap();
    let storage = Storage::new(directory.path());
    let id = storage.save(sample()).unwrap();
    storage
        .connection()
        .unwrap()
        .execute_batch(
            "CREATE TRIGGER reject_update BEFORE UPDATE ON saved_requests \
         BEGIN SELECT RAISE(ABORT, 'test write failure'); END;",
        )
        .unwrap();
    let mut input = sample();
    input.id = Some(id);
    input.name = "should not survive".to_string();
    assert_eq!(storage.save(input).unwrap_err().code, "STORAGE_FAILED");
    assert_eq!(storage.get(id).unwrap().name, "Create item");
}
