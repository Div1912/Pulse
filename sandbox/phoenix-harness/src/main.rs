//! Versus Sandbox harness binary. Refuses to start unless the artifacts match the lock file and a full guarded
//! open + close passes in a throwaway VM.

use std::collections::HashMap;

use phoenix_rise_litesvm_test::SdkLocalnetProgramPaths;
use pulse_phoenix_harness::artifacts;
use pulse_phoenix_harness::config::Config;
use pulse_phoenix_harness::engine::Engine;
use pulse_phoenix_harness::http::{App, SelfTest};
use pulse_spread_guard::intent::Operation;
use serde_json::json;

fn self_test(engine: &Engine) -> Result<serde_json::Value, String> {
    let mut s = engine.new_session("self-test", None).map_err(|e| e.message)?;
    let q = s
        .preview(Operation::Open, "SOL", "ETH", 20.0, 2.0, 50)
        .map_err(|e| e.message)?;
    let open = s.execute(&q.quote_id, engine).map_err(|e| e.message)?;
    if open.status != "pass" {
        return Err(format!(
            "self-test open did not pass: {:?} {:?}",
            open.error_name, open.error_detail
        ));
    }
    let q = s
        .preview(Operation::Close, "", "", 0.0, 0.0, 50)
        .map_err(|e| e.message)?;
    let close = s.execute(&q.quote_id, engine).map_err(|e| e.message)?;
    if close.status != "pass" || close.after.iter().any(|l| l.base_lots != 0) {
        return Err(format!(
            "self-test close did not pass: {:?} {:?}",
            close.error_name, close.error_detail
        ));
    }
    Ok(json!({
        "pair": "long SOL / short ETH",
        "open": { "status": open.status, "computeUnits": open.compute_units, "txBytes": open.tx_bytes, "signature": open.signature },
        "close": { "status": close.status, "computeUnits": close.compute_units, "txBytes": close.tx_bytes, "signature": close.signature },
    }))
}

fn main() {
    let config = match Config::from_env() {
        Ok(c) => c,
        Err(e) => {
            eprintln!("versus-sandbox: refusing to start: {e}");
            std::process::exit(2);
        }
    };
    let report = match artifacts::verify(&config) {
        Ok(r) => r,
        Err(e) => {
            eprintln!("versus-sandbox: refusing to start: {e}");
            std::process::exit(2);
        }
    };
    let paths = SdkLocalnetProgramPaths {
        ember: config.ember_so.clone(),
        flicker: config.flicker_so.clone(),
        flight: Some(config.flight_so.clone()),
        hawkeye: Some(config.hawkeye_so.clone()),
        phoenix_eternal: config.eternal_so.clone(),
    };
    let engine = Engine::new(paths, config.guard_so.clone(), report);
    eprintln!("versus-sandbox: running start-up self-test (guarded open + close in a throwaway VM)...");
    let detail = match self_test(&engine) {
        Ok(d) => d,
        Err(e) => {
            eprintln!("versus-sandbox: refusing to start: self-test failed: {e}");
            std::process::exit(3);
        }
    };
    eprintln!("versus-sandbox: self-test passed: {detail}");
    let app = App {
        config,
        engine,
        self_test: SelfTest { detail, ok: true },
        sessions: HashMap::new(),
    };
    if let Err(e) = app.serve() {
        eprintln!("versus-sandbox: server error: {e}");
        std::process::exit(1);
    }
}
