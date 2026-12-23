// Chrome does not let an extension pin itself, so ask, and only while it is not
// pinned. Newer Chrome says when that changes; older Chrome on the next visit.

export async function showPinTip(host, action) {
  const { isOnToolbar } = await action.getUserSettings();
  host.hidden = isOnToolbar;
  action.onUserSettingsChanged?.addListener((changed) => {
    if (changed.isOnToolbar !== undefined) host.hidden = changed.isOnToolbar;
  });
}
