//! Program artifacts: every Phoenix binary must match the committed lock file, byte for byte, or the harness refuses
//! to start. The Guard binary is built locally, so its hash is reported (not pinned).

use std::path::Path;

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::config::Config;

pub const RISE_SDK_COMMIT: &str = "417dd17d97ebb88fc8491766e9016343451fa249";

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LockFile {
    pub rise_sdk_commit: String,
    pub programs: Vec<LockedProgram>,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LockedProgram {
    pub name: String,
    pub id: String,
    pub sha256: String,
    pub bytes: u64,
    pub retrieved_at_slot: u64,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProgramReport {
    pub name: String,
    pub id: String,
    pub sha256: String,
    pub bytes: u64,
    pub retrieved_at_slot: Option<u64>,
    pub pinned: bool,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ArtifactReport {
    pub rise_sdk_commit: String,
    pub programs: Vec<ProgramReport>,
    pub guard: ProgramReport,
}

pub fn sha256_file(path: &Path) -> Result<(String, u64), String> {
    let bytes = std::fs::read(path).map_err(|e| format!("read {}: {e}", path.display()))?;
    Ok((hex::encode(Sha256::digest(&bytes)), bytes.len() as u64))
}

pub fn verify(config: &Config) -> Result<ArtifactReport, String> {
    let lock: LockFile = serde_json::from_slice(
        &std::fs::read(&config.programs_lock).map_err(|e| format!("read {}: {e}", config.programs_lock.display()))?,
    )
    .map_err(|e| format!("programs lock: {e}"))?;
    if lock.rise_sdk_commit != RISE_SDK_COMMIT {
        return Err(format!(
            "programs lock is for Rise {} but the harness is built against {RISE_SDK_COMMIT}",
            lock.rise_sdk_commit
        ));
    }
    let mut wanted: Vec<(&str, &Path)> = vec![
        ("phoenix-eternal", &config.eternal_so),
        ("ember", &config.ember_so),
        ("hawkeye", &config.hawkeye_so),
        ("flight", &config.flight_so),
    ];
    if let Some(p) = &config.flicker_so {
        wanted.push(("flicker", p));
    }
    let mut programs = Vec::new();
    for (name, path) in wanted {
        let locked = lock
            .programs
            .iter()
            .find(|p| p.name == name)
            .ok_or_else(|| format!("{name} is not in the programs lock"))?;
        let (sha, bytes) = sha256_file(path)?;
        if sha != locked.sha256 || bytes != locked.bytes {
            return Err(format!(
                "{name}: {} does not match the programs lock (sha256 {sha})",
                path.display()
            ));
        }
        programs.push(ProgramReport {
            bytes,
            id: locked.id.clone(),
            name: name.into(),
            pinned: true,
            retrieved_at_slot: Some(locked.retrieved_at_slot),
            sha256: sha,
        });
    }
    let (sha, bytes) = sha256_file(&config.guard_so)?;
    let guard = ProgramReport {
        bytes,
        id: pulse_spread_guard_id(),
        name: "pulse-spread-guard".into(),
        pinned: false,
        retrieved_at_slot: None,
        sha256: sha,
    };
    Ok(ArtifactReport {
        guard,
        programs,
        rise_sdk_commit: lock.rise_sdk_commit,
    })
}

pub fn pulse_spread_guard_id() -> String {
    solana_pubkey::Pubkey::new_from_array(pulse_spread_guard::ID).to_string()
}
