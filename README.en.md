# Ubuntu / Linux Desktop Adaptation

[简体中文](README.md) | **English**

An unofficial desktop adaptation for **Ubuntu / Linux amd64**. Current Debian package version: **1.0.0-2**.
This version fixes missing parent directory entries in the original Debian package.

## Features and target

An Ubuntu / Linux amd64 desktop console for **jailbreak adaptation and management of the DeepSeek `deepseek1214` model version in DSH NEXT**. `1214` refers to the DeepSeek model version, not the DSH NEXT application version.

- Deploy the bundled plugin and apply local DSH host patches.
- Detect the DSH installation and profiles, select the data directory, and display status.
- Provide configuration backup and plugin/prompt cleanup controls.

**Validation status:** Application installation, startup, and removal have been tested;
the complete plugin installation and jailbreak workflow for the DeepSeek `deepseek1214` model version has not been specifically validated.

## Windows version and original author

The Windows version is available through **QQ group 970972512**. The original author, **Rain**, is also in that group.
This repository provides the Ubuntu / Linux adaptation.

## Using the application

Comx manages deployment and host adaptation. Conversations take place in DSH NEXT.
The interface currently uses Chinese labels; their English meanings are included below.

### 1. Initialize DSH NEXT

Launch DSH NEXT, complete its first-run setup, make sure a profile has been created, and then exit.
If you already use DSH NEXT, you can proceed to the next step.

### 2. Open Comx and check the installation target

Run `comx` and select **Comx-Deepseekharness** in the left sidebar.
The **使用教程** (Usage tutorial) page contains instructions; installation controls are on the home page.

Check the **DSH 主目录** (DSH home directory) and detected profile:

- If the host is missing, click **打开 DSH** (Open DSH) and select `dsh-desktop-next`.
  A common Debian installation path is `/opt/DSH NEXT/dsh-desktop-next`.
- If the data directory is not initialized, click **选择 DSH 目录** (Select DSH directory).
  Select the directory containing `profiles`, usually `~/.dsh`.
- If no profile is found, initialize DSH NEXT first, then select the data directory it actually uses.

### 3. Enable backups and install

Save your ongoing work in DSH. Enable **自动备份** (Automatic backup) on the Comx home page,
then click **一键安装** (One-click installation).

Wait for the console at the bottom to finish. The intended sequence checks bundled resources,
installs the plugin, attempts to apply host patches, and restarts DSH. Do not repeatedly click Install during this process.

Creating a user-owned copy of the host for the first time can take a while.
Use the final console result to determine success or failure. Keep the complete log if an error occurs;
an open window alone does not confirm that plugin installation succeeded.

### 4. Continue in DSH NEXT

After installation succeeds, use the DSH NEXT instance started by the installer.
Configure your model service, select the DeepSeek `deepseek1214` model version, and start a conversation there.
Opening Comx or its tutorial page alone does not install the plugin.

If the log reports a managed copy under `~/.local/share/comx-b7/dsh-desktop/next/`,
use Comx's **打开 DSH** (Open DSH) button for later launches. The original system-menu shortcut may start the original installation.

This describes the intended workflow. The complete plugin and jailbreak workflow remains outside the validated scope.

### Cleanup controls

**清理插件与提示词** (Clean plugins and prompts) removes content; it is not an installation or activation button.
Its scope includes all custom plugins, skills, modes, and prompts. Check the scope and backup setting before using it.

## Download, installation, and troubleshooting

### Requirements

- **Linux x86_64 / amd64** only; ARM64 is not supported.
- A desktop environment and the GTK/NSS and other dependencies resolved by the system package manager.
- An installed and initialized [DSH Desktop / NEXT](https://github.com/anywhere-labs/dsh-desktop) for DSH features.

The default DSH data directory is `~/.dsh`. If you chose another location in DSH NEXT, use that same directory in Comx.

### Install a release package

When binary packages are available, download `comx-b7_1.0.0-2_amd64.deb` and its matching `SHA256SUMS.txt`
from [Releases](https://github.com/seriox7/comx_linux/releases). Put them in the same directory.
If no binary release is available, use the source build instructions below.

Open a terminal in the download directory:

```bash
# Check the package; continue only if the result is OK.
sha256sum -c SHA256SUMS.txt
sudo apt install ./comx-b7_1.0.0-2_amd64.deb
comx
```

You can also specify the DSH executable when launching:

```bash
DSH_APP="/opt/DSH NEXT/dsh-desktop-next" comx
```

Installing the application package does not automatically install the DSH plugin or activate Codex ARMOR.

### Startup problems

Collect the main-process startup log:

```bash
COMX_BOOTLOG=/tmp/comx-boot.log comx
cat /tmp/comx-boot.log
```

If the command is missing, check whether installation completed:

```bash
dpkg-query -W comx-b7
```

### Remove the application

```bash
sudo apt remove comx-b7
```

Removing the application does not automatically undo DSH host patches or delete user configuration.
If you need to restore the host, follow the plugin documentation, installation logs, and backups before removing the console.
Ubuntu screen reading is a system accessibility feature; this project does not disable or uninstall it.

## Build from source

Requires Linux, **Python 3.10+**, and **`dpkg-deb` with xz compression support**.
A system Node.js installation and a prebuilt Comx Debian package are not required.

The first build obtains **Electron 33.4.11 linux-x64** (approximately 102 MiB).
The official download URL, size, and SHA-256 are pinned in [build/runtime.lock.json](build/runtime.lock.json).
The runtime is stored in the Git-ignored `.cache/` directory.
Automatic downloads support Python's standard `https_proxy` / `HTTPS_PROXY` environment variables and do not change system proxy settings.

```bash
# Build from source resources and the pinned official runtime.
bash build/make-deb.sh

# Release maintainers: generate the expected checksum manifest separately.
python3 build/checksums.py --output dist/SHA256SUMS.txt dist/comx-b7_1.0.0-2_amd64.deb

# Verify against the existing manifest without changing it.
bash build/verify-deb.sh
```

For offline or unreliable-network builds, obtain the zip from the official URL in `runtime.lock.json`, then run:

```bash
python3 build/runtime.py --from-file /path/to/electron-v33.4.11-linux-x64.zip
bash build/make-deb.sh
```

The supplied archive must pass the pinned SHA-256 check. Historical packages in `vendor/` are not build dependencies.
With identical source, runtime, dpkg/xz versions, and `SOURCE_DATE_EPOCH`, independent builds can be compared byte for byte.
The default timestamp is fixed in the runtime lock file. Source changes require rebuilding and a new maintainer-generated checksum manifest.

## Repository layout

- `src/resources/`: application source, bundled resources, and third-party notices.
- `linux/`: launcher, desktop entry, and portable installer script.
- `build/`: runtime lock file and download, build, and verification scripts.
- `patches/`: interface changes.
- `dist/`: generated Debian packages and checksums; distributed as Release assets rather than tracked in Git.
- `test-results/`: local validation logs and screenshots, excluded from Git.

A source checkout must include `src/`, `linux/`, `build/`, `patches/`, and the top-level documentation.
Exclude caches, private configuration, credentials, profiles, sessions, and backups from publication.
Review the final Git file set for sensitive information before publishing.

## Validation scope

The actual test system was **Ubuntu 25.10 amd64**. These results do not establish compatibility with Ubuntu 22.04 or 24.04.
See [VALIDATION.md](VALIDATION.md) for build reproducibility, negative verification tests, installation, startup, removal, and restoration results.

Window tests use isolated HOME/XDG directories and Xvfb. They switch application pages without installing plugins,
applying DSH host patches, or activating ARMOR. Those optional operations were not validated in this test round.

## Attribution and permission

The original project author is **Rain**. The Windows version and author contact are available through **QQ group 970972512**.
According to this repository's maintainer, Rain has permitted this maintainer to publish the Ubuntu/Linux adaptation's
source and installers, including the Comx console and Codex ARMOR. The correspondence is retained privately.

**There is no project-wide MIT license.** The reported publication permission does not automatically grant a uniform
open-source license to third parties. Each component retains its own copyright, license, and attribution:
`smol-toml` uses BSD-3-Clause, `yaml` uses ISC, and the bundled community plugin retains its MIT license and upstream notices.

See the [license and permission notice](LICENSE), [attribution notice](NOTICE.md), and [component license review](LICENSE-REVIEW.md).

This is not an official DeepSeek product. Optional deployment operations modify relevant local configuration and host files.
Read the application instructions and upstream documentation before using those operations.
