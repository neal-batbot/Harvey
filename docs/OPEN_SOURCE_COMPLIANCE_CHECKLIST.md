# Open Source Compliance Checklist (Template)

Last updated: 2026-02-14
Owner: ____________________
Release: __________________

This checklist is a practical, low-friction baseline for Apache-2.0 + typical npm/Electron stacks. It is not legal advice.

## 1) Inventory and scope
- [ ] Define release artifact(s) (desktop installers, server binaries, containers).
- [ ] Freeze dependency versions (lockfiles committed).
- [ ] Generate SBOM (CycloneDX/SPDX) for each artifact.
- [ ] Capture license metadata for all direct + transitive dependencies.

## 2) License obligations (general)
- [ ] Preserve `LICENSE` for any upstream Apache-2.0 code included.
- [ ] Preserve copyright notices in source and binary distributions.
- [ ] Provide a `THIRD_PARTY_NOTICES.md` or equivalent in distribution.
- [ ] If there is a `NOTICE` file in upstream, include it in distribution.
- [ ] Avoid implying upstream endorsement (branding/trademarks).

## 3) Copyleft risk handling
- [ ] Identify any GPL/LGPL/AGPL dependencies (direct or transitive).
- [ ] If LGPL present, ensure distribution meets requirements (e.g., dynamic linking, relinking option, source availability for LGPL components, and license text included).
- [ ] If AGPL present, confirm network use obligations are understood and met.
- [ ] Record decision: keep/replace/isolate copyleft components.

## 4) Attribution and notices
- [ ] Add `THIRD_PARTY_NOTICES.md` listing dependency names, versions, and licenses.
- [ ] Add a section in README or About screen linking to notices.
- [ ] Ensure installer includes license/notice files (or accessible About/Legal page).

## 5) Code modification record
- [ ] Track changes from upstream (changelog or git history).
- [ ] Ensure modified files retain original headers.

## 6) Customer deliverables
- [ ] Provide customer-facing compliance note (summary of open-source usage and obligations).
- [ ] Provide a contact for open-source inquiries.

## 7) Ongoing governance
- [ ] Add pre-release license scan step (CI or manual).
- [ ] Review new dependencies for license changes.
- [ ] Maintain a “replaceable components” list for high-risk dependencies.

## Sign-off
Engineering: ____________________   Date: ____________
Legal/Compliance: __________________ Date: ____________
