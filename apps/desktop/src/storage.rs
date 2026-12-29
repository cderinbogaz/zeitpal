use super::Data;
use aes_gcm::{
    aead::{Aead, AeadCore, OsRng},
    Aes256Gcm, KeyInit,
};
use rusqlite::Connection;
pub struct Store(Connection, Aes256Gcm);
type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;
impl Store {
    pub fn load(dir: std::path::PathBuf) -> Result<(Self, Data)> {
        std::fs::create_dir_all(&dir)?;
        let db = Connection::open(dir.join("outbox.sqlite"))?;
        db.execute_batch(
            "CREATE TABLE IF NOT EXISTS snapshot(id INTEGER PRIMARY KEY, encrypted BLOB NOT NULL)",
        )?;
        let entry = keyring::Entry::new("com.zeitpal.desktop", "outbox-v1")?;
        let key = match entry.get_secret() {
            Ok(k) => k,
            Err(keyring::Error::NoEntry) => {
                let k = Aes256Gcm::generate_key(&mut OsRng);
                entry.set_secret(&k)?;
                k.to_vec()
            }
            Err(e) => return Err(e.into()),
        };
        let store = Self(
            db,
            Aes256Gcm::new_from_slice(&key).map_err(|_| "Invalid key")?,
        );
        let data = match store
            .0
            .query_row("SELECT encrypted FROM snapshot WHERE id=1", [], |row| {
                row.get::<_, Vec<u8>>(0)
            }) {
            Ok(blob) if blob.len() > 12 => serde_json::from_slice(
                &store
                    .1
                    .decrypt(blob[..12].into(), &blob[12..])
                    .map_err(|_| "Cannot unlock queue")?,
            )?,
            Err(rusqlite::Error::QueryReturnedNoRows) => Data::default(),
            _ => return Err("Cannot read queue".into()),
        };
        Ok((store, data))
    }
    pub fn save(&self, data: &Data) -> Result<()> {
        let nonce = Aes256Gcm::generate_nonce(&mut OsRng);
        let mut blob = nonce.to_vec();
        blob.extend(
            self.1
                .encrypt(&nonce, serde_json::to_vec(data)?.as_slice())
                .map_err(|_| "Encryption failed")?,
        );
        self.0
            .execute("INSERT OR REPLACE INTO snapshot VALUES(1,?)", [blob])?;
        Ok(())
    }
}
