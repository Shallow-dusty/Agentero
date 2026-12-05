//! Write a shared `paper_export` result to the requested CLI destination.
use crate::error::{CliError, ExitCode};
use serde_json::{json, Value};
use std::io::Write;
use std::path::Path;

pub fn write_output(result: Value, output: &str) -> Result<Value, CliError> {
    if output == "-" {
        return Ok(result);
    }
    let path = Path::new(output);
    let mut temporary = tempfile::NamedTempFile::new_in(
        path.parent()
            .filter(|p| !p.as_os_str().is_empty())
            .unwrap_or(Path::new(".")),
    )?;
    temporary.write_all(result["content"].as_str().unwrap_or_default().as_bytes())?;
    temporary.persist_noclobber(path).map_err(|e| {
        if e.error.kind() == std::io::ErrorKind::AlreadyExists {
            CliError::new(
                "already_exists",
                "output file already exists",
                ExitCode::Conflict,
            )
        } else {
            CliError::from(e.error)
        }
    })?;
    Ok(json!({"format":result["format"],"count":result["count"],"path":output}))
}
