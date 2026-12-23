import React, { useState } from 'react';
import { LIST_PAGE, TOPIC_STORE } from '../../services/topicStore.js';

/** The public list a scheduled job searches, and how to put this device's topics on it. */
export function SearchList({ list, topics }) {
    const [copied, setCopied] = useState(null);
    const missing = topics.filter(topic => !topic.options?.paused && !list.topics[topic.id]).map(topic => topic.name);
    const copy = async () => {
        // The text is shown as well: it can be checked first, and copied by hand if the browser refuses.
        try { await navigator.clipboard.writeText(list.text); setCopied('Copied.'); } catch { setCopied('Select this text and copy it.'); }
    };
    return (
        <section className="following-panel">
            <h2>Automatic search</h2>
            <p className="following-note">GitHub searches the topics on your list, usually every hour or two, even while this app is closed. {missing.length ? <>Not on it: <strong>{missing.join(', ')}</strong>.</> : 'Your topics are all on it.'}</p>
            <div className="following-page__tools">
                <button type="button" className="following-button" onClick={copy}>Copy my topics</button>
                <a className="following-button" href={LIST_PAGE} target="_blank" rel="noreferrer">Open the list</a>
            </div>
            {copied && <>
                <p className="following-note" role="status">{copied}</p>
                <textarea className="following-list-text" readOnly rows={Math.min(14, list.text.split('\n').length)} value={list.text} onFocus={event => event.target.select()} aria-label="My topics as a list" />
            </>}
            <p className="following-note">To change it, sign in to GitHub as <strong>{TOPIC_STORE.split('/')[0]}</strong>, copy your topics, open the list, replace everything there with them and save. If GitHub offers a fork, you are signed in to another account. Anyone can see the list.</p>
        </section>
    );
}
