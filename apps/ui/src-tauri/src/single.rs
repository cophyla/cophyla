// One shell at a time on macOS. tauri-plugin-single-instance there looks for a socket in /tmp,
// and when it finds none to connect to, deletes the file and listens on it itself: two shells
// started in the same instant (an update's two launchers, the daemon's and the app's) both
// found none, and both ran, each with its own tray icon and its own link, the second's socket
// taking the first's place. A lock on a file in the app's own folder (the system's flock,
// gone with the process however it ends) is taken first, by one shell alone; another hands
// its arguments to the one that holds it, through the plugin's socket as a second start always
// did, and exits. Elsewhere the plugin is sound (a named mutex, a D-Bus name) and has it alone.

use std::fs::{File, OpenOptions, TryLockError};
use std::io::Write;
use std::os::unix::net::UnixStream;
use std::path::{Path, PathBuf};

/// The lock's file, beside the app's log folder.
const LOCK_NAME: &str = "shell.lock";

pub enum Claim {
    /// This shell is the one: the lock is held while the file stays open.
    Mine(#[allow(dead_code)] File),
    /// Another shell holds it.
    Taken,
}

/// The lock's place: the app's local data folder, named by its identifier.
pub fn lock_path() -> Option<PathBuf> {
    dirs::data_local_dir().map(|d| d.join(crate::notify::AUMID).join(LOCK_NAME))
}

/// Takes the lock at `path`, or finds it taken. An error says why it could not be asked at all.
pub fn claim(path: &Path) -> std::io::Result<Claim> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let file = OpenOptions::new().create(true).truncate(false).write(true).open(path)?;
    match file.try_lock() {
        Ok(()) => Ok(Claim::Mine(file)),
        Err(TryLockError::WouldBlock) => Ok(Claim::Taken),
        Err(TryLockError::Error(e)) => Err(e),
    }
}

/// The plugin's socket for this app (`/tmp/<identifier, dots and dashes as underscores>_si.sock`).
pub fn socket_path(identifier: &str) -> PathBuf {
    PathBuf::from(format!("/tmp/{}_si.sock", identifier.replace(['.', '-'], "_")))
}

/// What the plugin reads off its socket: the working folder, two NULs, the arguments joined by NUL.
pub fn hand_over_message(cwd: &str, args: &[String]) -> Vec<u8> {
    let mut m = cwd.as_bytes().to_vec();
    m.extend_from_slice(b"\0\0");
    m.extend_from_slice(args.join("\0").as_bytes());
    m
}

/// Hands this start's arguments to the shell that holds the lock, as the plugin would.
pub fn hand_over(socket: &Path) -> std::io::Result<()> {
    let cwd = std::env::current_dir().unwrap_or_default().to_string_lossy().into_owned();
    let args: Vec<String> = std::env::args().collect();
    let mut stream = UnixStream::connect(socket)?;
    stream.write_all(&hand_over_message(&cwd, &args))?;
    stream.flush()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn one_holder_at_a_time_and_the_next_once_it_is_gone() {
        let dir = std::env::temp_dir().join(format!("cophyla-single-test-{}", std::process::id()));
        let path = dir.join("nested").join(LOCK_NAME);
        let first = claim(&path).unwrap();
        assert!(matches!(first, Claim::Mine(_)));
        // a second open of the file is another holder to flock, as another process is
        assert!(matches!(claim(&path).unwrap(), Claim::Taken));
        drop(first);
        assert!(matches!(claim(&path).unwrap(), Claim::Mine(_)));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn the_hand_over_reads_as_the_plugin_reads_it() {
        assert_eq!(socket_path("com.fareaststudios.cophyla.desktop"), PathBuf::from("/tmp/com_fareaststudios_cophyla_desktop_si.sock"));
        let m = hand_over_message("/Users/u", &["/x/cophyla-ui".into(), "--hidden".into()]);
        let s = String::from_utf8(m).unwrap();
        let (cwd, args) = s.split_once("\0\0").unwrap();
        assert_eq!(cwd, "/Users/u");
        assert_eq!(args.split('\0').collect::<Vec<_>>(), ["/x/cophyla-ui", "--hidden"]);
    }
}
