# First Install Debugging

When testing auth flows or behavior for new users, simulate a fresh install.

## Steps

```bash
# 1. Clear all app data (auth, database, settings)
rm -rf ~/Library/Application\ Support/Agents\ Dev/

# 2. Reset macOS protocol handler registration (if testing deep links)
/System/Library/Frameworks/CoreServices.framework/Versions/A/Frameworks/LaunchServices.framework/Versions/A/Support/lsregister -kill -r -domain local -domain system -domain user

# 3. Clear app preferences
defaults delete dev.21st.agents.dev  # Dev mode
defaults delete dev.21st.agents      # Production

# 4. Run in dev mode with clean state
bun run dev
```

## Common First-Install Bugs

- **OAuth deep link not working**: Launch Services may not recognize protocol handlers on first launch. User may need to click "Sign in" again.
- **Folder dialog not appearing**: Window focus timing. Fixed by ensuring window focus before `dialog.showOpenDialog()`.

## Dev vs Production

| | Dev | Production |
|---|-----|------------|
| Protocol | `twentyfirst-agents-dev://` | `twentyfirst-agents://` |
| userData | `~/Library/Application Support/Agents Dev/` | `~/Library/Application Support/Agents/` |
