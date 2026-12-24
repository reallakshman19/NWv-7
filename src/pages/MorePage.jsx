import React from 'react';
import { Link } from 'react-router-dom';
import Header from '../components/Header';
import { useMorePageViewModel } from '../viewModels/useMorePageViewModel.js';
import { useShellRuntimeProps } from '../viewModels/useShellRuntimeProps';
import './MorePage.css';

function MorePage() {
    const shellRuntimeProps = useShellRuntimeProps();
    const { groups } = useMorePageViewModel();
    return (
        <div className="page-container">
            <Header title="More" showBack backTo="/" shellRuntimeProps={shellRuntimeProps} />

            <main className="main-content more-page">
                {groups.map(group => (
                    <section key={group.label} aria-label={group.label}>
                        <h2>{group.label}</h2>
                        <ul>{group.items.map(item => (
                            <li key={item.to}><Link to={item.to}><span aria-hidden="true">{item.icon}</span> <span>{item.label}</span></Link></li>
                        ))}</ul>
                    </section>
                ))}
            </main>
        </div>
    );
}

export default MorePage;
