// Cross-tab synchronization uses the native storage event. Same-tab topic
// changes need a separate notification after persistence succeeds.
export const FOLLOWED_TOPICS_CHANGED = 'nw:followed-topics-changed';
export function notifyFollowedTopicsChanged() {
    if (typeof window !== 'undefined') window.dispatchEvent(new window.Event(FOLLOWED_TOPICS_CHANGED));
}
