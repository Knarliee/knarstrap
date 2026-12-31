# Publish Knarstrap on GitHub Pages

The site and both workflows are ready. This PC has no GitHub login, so these last steps must be run by you (or by an agent after you connect GitHub).

## 1. Make an empty repository on GitHub

Create a new public repository named `knarstrap`. Do not add a README, license or `.gitignore`; the project already has them.

## 2. Push this folder and the version tag

This folder is already a git repository with the `main` branch, the 1.0.0 commit and the local tag `v1.0.0`. Run these commands in the project folder. Replace `YOUR-NAME` with your GitHub user name.

```
git remote add origin https://github.com/YOUR-NAME/knarstrap.git
git push -u origin main
git push origin v1.0.0
```

`docs/downloads/` is ignored by git, so the large archives are not pushed. The tag starts the release workflow, which builds all four downloads on GitHub and adds them to the **v1.0.0** Release.

## 3. Turn on GitHub Pages

In the repository, open **Settings → Pages → Build and deployment** and set **Source** to **GitHub Actions**.

The **Deploy GitHub Pages** workflow then publishes the site at:

```
https://YOUR-NAME.github.io/knarstrap/
```

On that address, the download buttons point to the files in the **v1.0.0** GitHub Release. The **Source on GitHub** links also appear.

## Check after the workflows finish

1. **Actions** shows two green runs: `Deploy GitHub Pages` and `Build release downloads`.
2. The release page has four archives and `SHA256SUMS.txt`:
   - `Knarstrap-1.0.0-Windows-x64.zip`
   - `Knarstrap-1.0.0-macOS-arm64.zip`
   - `Knarstrap-1.0.0-macOS-x64.zip`
   - `Knarstrap-1.0.0-Linux-x64.tar.gz`
3. Open the Pages address. Click each download button and check that a file starts to download.
4. Check that the Windows archive opens and shows `Knarstrap/Knarstrap.exe`.

The macOS runner ad-hoc signs `Knarstrap.app` with `codesign` before it packs the ZIP. The build is still not notarized by Apple.

To make a new version later, update the version in `package.json`, the `data-version` value and download file names in `docs/index.html`, `FILES` in `docs/site.js`, and the links in `README.md`. Then push a new tag such as `v1.0.1`.
