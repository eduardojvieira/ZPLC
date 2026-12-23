---
slug: /getting-started/install
id: install
title: Install ZPLC
sidebar_label: Install
description: 'Download, verify, open, update and remove ZPLC on Windows, macOS and Linux, from the one channel that exists today: GitHub releases.'
tags: [install, download, verify]
---

# Install ZPLC

This page gets ZPLC onto your computer: which file to download, how to check it, what your system asks the first time
you open it, and how to update and remove it. ZPLC is a desktop application for Windows, macOS and Linux. There is no
hosted or browser version.

The install takes about 5 minutes: the download, the check and the first launch. Every journey in these pages that
starts from a clean install counts these 5 minutes.

## Download

Every installer is a file of a [GitHub release](https://github.com/eduardojvieira/ZPLC/releases). Find the line of
your system, check the file against `SHA256SUMS` ([Verify the download](#verify-the-download)) and open it.

- **Windows:** the `setup-unsigned.exe` installer, or the `portable-unsigned.exe` file. It is unsigned: Windows shows
  **Windows protected your PC**; choose **More info**, then **Run anyway**. Where Smart App Control is on, it blocks the
  file and offers no override.
- **macOS:** the `.dmg`, or the `.zip`, for Apple silicon (`arm64`) or Intel (`x64`). The app is signed only ad hoc
  and is not notarized, because notarization needs a paid Apple account that this project does not use: macOS says it
  could not verify the app; choose **Done**, then **System Settings**, **Privacy & Security**, **Open Anyway**.
- **Linux:** the `.deb` (Debian, Ubuntu) or the `.rpm` (Fedora), for `x64` or `arm64`; the AppImage only when neither
  fits. They are unsigned and nothing asks you, so the checksum is your check. The packages install the udev rule for
  the boards, and the AppImage needs FUSE.

Release candidates are marked as prereleases on the releases page. GitHub marks the
newest stable release as **Latest**: take the files of that one.

## Channels

| Channel                                                            | State                    | What it is                                                                                                                                                                                   |
| ------------------------------------------------------------------ | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [GitHub releases](https://github.com/eduardojvieira/ZPLC/releases) | Live                     | Installers for Windows, macOS and Linux, the standalone command line and MCP server, a bill of materials and checksums.                                                                      |
| Build from source                                                  | Works on Linux and macOS | The steps of [Run ZPLC from source](./index.md#run-zplc-from-source).                                                                                                                        |
| Homebrew cask, Arch User Repository                                | Not live yet             | The pipeline can write both for every published release ([below](#homebrew-and-arch-linux-not-live-yet)); there is nothing to install until the project creates the tap and the AUR package. |
| Microsoft Store, winget                                            | Not yet submittable      | These channels need a signing identity or an account that the project does not have.                                                                                                         |

Do not install ZPLC from a package manager or a store. Until a channel above is live, any package that says it is ZPLC
did not come from this project.

## What is signed

| System  | Signature of the installer                                                             | What the system does                                                  |
| ------- | -------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Windows | None. The file name says `unsigned`.                                                   | SmartScreen warns; Smart App Control, when it is on, blocks the file. |
| macOS   | Ad hoc: the bundle is sealed but has no developer identity, and it is never notarized. | Gatekeeper treats it as an app from an unidentified developer.        |
| Linux   | None.                                                                                  | Nothing asks you; check the checksum yourself.                        |

Integrity comes from the checksums and from a build provenance attestation, both shown [below](#verify-the-download).
The notes of every release list the signing state of each file, and say so when a check of that run did not pass.

## Files of a release

The release pipeline names its installers from one template, in lower case with no spaces (only the `AppImage`
extension keeps its capitals): `zplc-<version>-<system>-<architecture>[-<variant>].<extension>`.

| Your system                | File                                                                                                               |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Windows, Intel or AMD      | `zplc-<version>-win-x64-setup-unsigned.exe`, or `zplc-<version>-win-x64-portable-unsigned.exe` to run in place     |
| Windows on ARM             | `zplc-<version>-win-arm64-setup-unsigned.exe`, or `zplc-<version>-win-arm64-portable-unsigned.exe` to run in place |
| macOS, Apple silicon       | `zplc-<version>-mac-arm64.dmg`                                                                                     |
| macOS, Intel               | `zplc-<version>-mac-x64.dmg`                                                                                       |
| Linux, Debian and Ubuntu   | `zplc-<version>-linux-amd64.deb` (`arm64` on ARM)                                                                  |
| Linux, Fedora family       | `zplc-<version>-linux-x86_64.rpm` (`aarch64` on ARM)                                                               |
| Linux, other distributions | `zplc-<version>-linux-x86_64.AppImage` (`arm64` on ARM)                                                            |

The variant is `setup` or `portable` for the two Windows files, followed by `unsigned` while they carry no signature.
Each package format spells the Linux architecture as its own tooling does. The pipeline checks the name and the type of
every file before it bundles them. The `zplc-cli-<version>-<system>-<architecture>` and
`zplc-mcp-<version>-<system>-<architecture>` executables of a release need no installer, no Node.js and no Bun; they
are not signed either.

## Verify the download

Download `SHA256SUMS` from the same release, into the folder of the file, and compare. Run the command of your system:

```text
Linux:    sha256sum --ignore-missing -c SHA256SUMS
macOS:    grep '<file>$' SHA256SUMS | shasum -a 256 -c -
Windows:  Get-FileHash .\<file> -Algorithm SHA256
```

On Linux and macOS the line of your file must end in `OK`. On Windows, compare the printed hash with the line of your file
in `SHA256SUMS`. Do not open a file whose hash is different.

The release notes give a shorter command for macOS, `shasum -a 256 -c SHA256SUMS`. It checks every file of the release, so
it prints `FAILED open or read` for each one that you did not download and ends with an error: read only the line of your
file.

Each release that the pipeline makes also carries a build provenance attestation for every file, which says which run of
the project's workflow built it. With the GitHub CLI:

```text
gh attestation verify <file> --repo eduardojvieira/ZPLC
```

The release also lists one bill of materials per platform, in the CycloneDX format, named
`ZPLC-<version>-<platform>.cdx.json`. It lists the components that went into the build.

A matching checksum shows that the file is the one that was published, and an attestation shows where it was built.
Neither shows that the program is safe, and neither changes what Windows or macOS ask you at the first launch.

## First launch

### Windows

1. Run the `setup-unsigned.exe` file, or the `portable-unsigned.exe` file, which needs no installation.
2. SmartScreen shows **Windows protected your PC**. Select **More info**, then **Run anyway**. Because the files are
   unsigned, SmartScreen asks again for every new version. See
   [Microsoft's SmartScreen documentation](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation).
3. If Windows blocks the file and offers no **Run anyway**, Smart App Control is on. It blocks every unsigned app, and
   Microsoft documents no override for a single app. To run ZPLC on that computer, turn it off in Windows Security. Read
   first what that changes, on [Microsoft's Smart App Control page](https://support.microsoft.com/en-us/topic/what-is-smart-app-control-285ea03d-fa88-4d56-882e-6698afdb7003).
   Running ZPLC from source is not a way around it: those steps are for Linux and macOS.

### macOS

1. Open the DMG, drag **ZPLC** to Applications and open it.
2. macOS says it could not verify the app, because the app is not notarized: notarization needs a paid Apple Developer
   Program membership, and this project uses no paid service. Choose **Done**, not **Move to Trash**.
3. Open **System Settings**, then **Privacy & Security**. In the **Security** section, choose **Open Anyway** next to the
   ZPLC message, confirm, and enter your password. The button stays available for about an hour after the failed
   attempt. See [Apple's instructions](https://support.apple.com/guide/mac-help/open-a-mac-app-from-an-unknown-developer-mh40616/mac).

If macOS reports that the app is damaged and offers only **Move to Trash**, the cause is the quarantine flag that macOS
put on the download. Removing it skips the check of macOS, so do it only after the checksum matches:

```bash
xattr -dr com.apple.quarantine "/Applications/ZPLC.app"
```

### Linux

Install the `.deb` or the `.rpm` first. The package manager brings the libraries the application needs, installs the
[udev rule of the boards](#linux-serial-port-access) and removes everything when you uninstall. Use the AppImage only
when neither package fits your distribution.

```bash
# Debian, Ubuntu and their derivatives (DEB)
sudo apt install ./zplc-<version>-linux-amd64.deb

# Fedora and the RHEL family (RPM)
sudo dnf install ./zplc-<version>-linux-x86_64.rpm
```

The pipeline that builds a release installs the `.deb` on Debian 13 and Ubuntu 24.04 and the `.rpm` on Fedora, in clean
containers, before it publishes them, and the notes of the release say whether that check passed. A package of a
release that was not made by the pipeline has not had that check.

The AppImage is published for every release and needs nothing installed, with these prerequisites:

- FUSE: the `fusermount3` program of the `fuse3` package, or the older `fusermount`. The AppImage runtime is static and
  needs no `libfuse2`. Without FUSE, run the file with `--appimage-extract-and-run`, an option of the AppImage runtime.
- On Ubuntu 24.04 and later, AppArmor restricts the Chromium sandbox of an application that is not installed by a
  package. Neither this nor FUSE was tried with ZPLC, which is why the packages come first.
- It installs nothing outside its own file, so it installs no udev rule: use the group of
  [serial port access](#linux-serial-port-access).

```bash
chmod +x zplc-<version>-linux-x86_64.AppImage
./zplc-<version>-linux-x86_64.AppImage
```

## Linux: serial port access

ZPLC opens a serial port only when you connect a board yourself. On Linux a board that shows up as `/dev/ttyACM0` or
`/dev/ttyUSB0` belongs to a group, and your user has to be allowed to open it.

**The `.deb` and the `.rpm` do this for you** for the boards whose USB identifier the project has recorded. They install
`/usr/lib/udev/rules.d/70-zplc-boards.rules`, which tells `systemd-logind` to give the user who is logged in at the
machine access to those serial devices while the session lasts, with no group and no reboot. The rule is generated from
the project's list of board USB identifiers (`tools/hil/usb-ids.json`), so it covers exactly the boards that list
names. Today that is the two RP2040 boards, Raspberry Pi Pico and Waveshare RP2040-Zero (`2e8a:000a`), and the
ESP32-S3-DevKitC-1 on its native port marked USB (`303a:1001`). The other boards have no recorded identifier yet and
need the group below; so does the ESP32-S3's UART bridge port.

To apply the rule to a board that is already plugged in, without rebooting, reload the rules and replay the device
events, or unplug the board and plug it in again:

```bash
sudo udevadm control --reload-rules
sudo udevadm trigger --subsystem-match=tty --action=add
getfacl /dev/ttyACM0   # an entry for your user means the rule applied
```

**The group, for the AppImage and for the boards the rule does not name:**

```bash
ls -l /dev/ttyACM0
sudo usermod -aG dialout "$USER"
```

The group is `dialout` on Debian, Ubuntu and Fedora and `uucp` on Arch; use the group that `ls -l` prints. Log out and in
again for the change to apply. This is the general Linux procedure; what has been tested with a board, and what has not,
is on [Hardware support](../reference/capabilities-evidence.md).

## Homebrew and Arch Linux (not live yet)

Two more channels are prepared and are not live yet. A workflow that runs when a person publishes a release
(`update-channels.yml`) reads the `SHA256SUMS` of that release and writes the files below. The tap and the AUR package do
not exist until the project creates them, so do not look for them today.

- **Homebrew (not yet live).** Until the tap exists, nothing installs from it. The cask that the pipeline will write
  installs the `.zip` of your architecture, pinned by its SHA-256, with one fully qualified command:

  ```text
  brew install --cask eduardojvieira/zplc/zplc
  ```

  The cask removes the macOS quarantine flag from the installed application (decision D-01, option A), so it opens with
  no dialog. That skips the check of macOS that the DMG route shows you; what protects you instead is the checksum,
  which the package manager verifies before it installs, and the build attestation of the release. If you prefer the
  dialogs, use the DMG and its steps above. If the package manager starts to reject casks that do this, the cask will no
  longer remove the flag and the steps of the DMG apply.

- **Arch Linux (not yet live).** Until the AUR package exists, nothing installs from it. The package, `zplc-bin`, will
  repackage the `.deb` of the release for `x86_64` and `aarch64`, with the checksum of the release and the udev rule of
  the boards. It will be installed with an AUR helper or `makepkg -si`, and only after the project creates it. It is
  built from the same file as the `.deb`, so the checksum you would check is the same.

The `.dmg`, the `.zip`, the `.deb`, the `.rpm` and the AppImage stay published for every release whether or not these
channels are live.

## Update

ZPLC never updates itself. To find out whether a newer release exists, turn on **Check for a newer release when ZPLC
starts** in Preferences, or press **Check now**. The check is off by default; it asks the GitHub releases of this project
for the latest published release, sends nothing about you, and shows a version and a link. It downloads and installs
nothing. When a newer release exists, ZPLC shows a notice with its version, the address of the release and the step for
your system; dismiss it and it comes back only for a still newer release. When you are offline, or the answer cannot be
read, it shows nothing.

To update, download the new file, verify it as above, then install it over the old one (Windows setup; macOS: replace
the app in Applications; Linux: install the new package or replace the AppImage). Your projects are folders that you
chose, so an update does not touch them.

Upgrading from a release candidate that was called `ZPLC IDE`: the application now uses a folder named `ZPLC` and, on
its first start, copies the old `ZPLC IDE` folder into it once and leaves the old folder in place. Settings, recent
projects, lesson progress and recovery copies carry over. The operating system's secure storage (the macOS keychain, and
possibly the Linux keyring) may not carry the entries over, so a stored AI assistant key may need to be entered again.

## Uninstall

| System            | How                                                               |
| ----------------- | ----------------------------------------------------------------- |
| Windows, setup    | **Settings**, **Apps**, **Installed apps**, then remove **ZPLC**. |
| Windows, portable | Delete the `portable-unsigned.exe` file.                          |
| macOS             | Drag **ZPLC** from Applications to the Trash.                     |
| Linux, RPM        | `sudo dnf remove zplc`                                            |
| Linux, DEB        | `sudo apt remove zplc`                                            |
| Linux, AppImage   | Delete the file.                                                  |

ZPLC keeps its preferences, recent projects, lesson progress, recovery copies and the program of the simulation
(`native-simulation`) in the user-data folder of the application for your account; removing the application does not
remove it. Your project folders are never inside it.

## Known limit on Windows: simulator communication

In 2.1.0 the simulator on Windows has no Modbus or MQTT blocks, no loopback and no device link. The Windows runtime is
built without the host communication sources (the same as in 2.0.1), so a block of those services answers "no handler".
These lessons need them: `modbus-coil-fbd`, `modbus-register-round-trip` and `mqtt-publish-subscribe`. On Windows each
one says so when it opens: you can read it and write the program, but its Check cannot run. To run it, open the same
lesson on Linux or macOS. This is a statement of a limit, not a measurement.

## Troubleshooting

| What you see                                                                                                | Why                                                                                                                                                           | What to do                                                                                                           |
| ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| **Windows protected your PC**                                                                               | SmartScreen: the file is unsigned.                                                                                                                            | **More info**, then **Run anyway**, after the checksum matched.                                                      |
| Windows blocks the file and has no **Run anyway**                                                           | Smart App Control is on.                                                                                                                                      | Turn it off in Windows Security: [First launch](#windows).                                                           |
| macOS says it could not verify the app                                                                      | The app has no developer identity and is not notarized.                                                                                                       | **Open Anyway** in **Privacy & Security**.                                                                           |
| macOS says the app is damaged                                                                               | The quarantine flag of the download, on an app that is not notarized.                                                                                         | Check the checksum, then remove the flag with `xattr`.                                                               |
| The checksum does not match                                                                                 | The download is incomplete, or it is not the published file.                                                                                                  | Download it again. If it still differs, do not open it.                                                              |
| `gh attestation verify` fails                                                                               | The file was not built by the project's workflow, or it belongs to a release that was made by hand.                                                           | Check the checksum and download from the releases page of this repository.                                           |
| The AppImage does not start                                                                                 | The system has no `fusermount3` or `fusermount` program, or, on Ubuntu 24.04 and later, AppArmor restricts the Chromium sandbox. Neither was tried with ZPLC. | Use the `.rpm` or `.deb` where your system supports it, or run ZPLC from source.                                     |
| The port of a board is refused                                                                              | Your user is not in the serial group.                                                                                                                         | See [Linux: serial port access](#linux-serial-port-access).                                                          |
| The simulation does not start, or the target selector says **Simulation, degraded**, in a build from source | The native runtime is a separate program.                                                                                                                     | Build it with `bun run build:runtime` and start ZPLC again: [Run ZPLC from source](./index.md#run-zplc-from-source). |

If your problem is not here, open an issue from the bug report template of the
[repository](https://github.com/eduardojvieira/ZPLC/issues). Do not put credentials or device identifiers in it.

What ZPLC does not do, and what to test before it runs a machine: [Safety and limitations](../safety-and-limitations.md).
