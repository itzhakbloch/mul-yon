# Syncing a Separate Edition Repository with `Mul-Yon`

Downstream or private edition repositories that keep optional plug-ins (such as errands checklists or playable arcade overlays) mounted via `public/src/app/world-extensions.js` can pull every future living-world upgrade from `upstream/master` without re-applying detach commits.

## One-Time Setup

```powershell
Set-Location "<target-edition-dir>"
git remote add upstream <mul-yon-repo-url-or-path>
git fetch upstream
```

## Sync Workflow

If `upstream/master` contains an isolated detach commit (`<detach-sha>`) that you want to skip so your edition keeps its mounted extensions:

```powershell
git fetch upstream
git merge -s ours --no-edit <detach-sha>
git merge upstream/master
```

Or use the helper script in this repository:

```powershell
powershell -ExecutionPolicy Bypass -File tools/sync-edition.ps1 `
  -TargetRepo "<target-edition-dir>" `
  -SkipCommits "<detach-sha>"
```

## Parameters (`tools/sync-edition.ps1`)

- `-TargetRepo` (required): Local path to the target edition git repository.
- `-SkipCommits` (optional): One or more commit SHAs to record with `git merge -s ours --no-edit` before merging `upstream/<Branch>`.
- `-UpstreamRemote` (optional, default `upstream`): Remote name pointing at the main `mul-yon` repository.
- `-Branch` (optional, default `master`): Upstream branch to merge.

## Notes

- Because `world-extensions.js` isolates optional overlays behind a stable lifecycle contract (`init`, `onInteract`, `onKeyDown`, `onTick`, `getExtraPrompts`, `setPhotoMode`, `isOverlayOpen`, `reset`, `dispose`), merging future world, rendering, audio, and door upgrades from `upstream/master` stays clean and low-conflict.
- Always run the target repository's test suite after syncing.
