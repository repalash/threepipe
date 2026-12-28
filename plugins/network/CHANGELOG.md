# Changelog for @threepipe/plugin-network

All notable changes to this plugin will be documented in this file.

[//]: # (The format is based on [Keep a Changelog]&#40;https://keepachangelog.com/en/1.1.0/&#41;, and this project adheres to [Semantic Versioning]&#40;https://semver.org/spec/v2.0.0.html&#41;.)

## [Unreleased]

### Added

- `TransfrSharePlugin.uploadFile(file)`: uploads a file and returns its link. A file over `maxSingleUploadBytes` (100 MB, what transfr.one takes in one request) is sent in parts (transfr's multipart upload, up to the server's limit) and joined into one file with one link, with the progress in the asset manager's process state; a failed part is sent again (`partRetries`, 2). `getLink()` uses it, so sharing a scene over 100 MB works (it failed with "Failed to upload file")

### Fixed

- `TransfrSharePlugin`: a failed upload throws with the server's message and `status` (e.g. the size limit), and clears the "Uploading" process state (it stayed). The share alert says the file is deleted in 7 days (it said 5-7)

## [0.1.5] - 2025-09-03

### Changed

- Update [threepipe](https://threepipe.org/) `peerDependency` to [0.1.0](https://github.com/repalash/threepipe/releases/tag/v0.1.0)

[unreleased]: https://github.com/repalash/threepipe/tree/master/plugins/network
[0.1.4]: https://github.com/repalash/threepipe/releases/tag/@threepipe/plugin-network-v0.1.4
[0.1.5]: https://github.com/repalash/threepipe/releases/tag/@threepipe/plugin-network-0.1.5
