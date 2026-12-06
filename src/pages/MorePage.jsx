import { useHealthChecks, check } from '../components/PageHealth.jsx';
import React from 'react';
import { Link } from 'react-router-dom';
import Header from '../components/Header';
import { MORE_NAV_ITEMS } from '../config/navigation.js';
import { useShellRuntimeProps } from '../viewModels/useShellRuntimeProps';

function MorePage() {
    const shellRuntimeProps = useShellRuntimeProps();
    useHealthChecks('navigation',[check('navigation','Navigation only','neutral','No content quality score')]);
    return (
        <div className="page-container">
            <Header title="More" showBack backTo="/" shellRuntimeProps={shellRuntimeProps} />

            <main className="main-content" style={{ padding: '16px' }}>
                <div className="dashboard-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 280px), 1fr))', gap: '16px' }}>
                    {MORE_NAV_ITEMS.map(item => (
                        <Link key={item.path} to={item.path} style={{ textDecoration: 'none', color: 'inherit' }}>
                            <div className="modern-card" style={{ display: 'flex', alignItems: 'center', gap: '16px', cursor: 'pointer' }}>
                                <span aria-hidden="true" style={{ fontSize: '2rem' }}>{item.icon}</span>
                                <div>
                                    <h3 style={{ margin: '0 0 4px 0', fontSize: '1.1rem' }}>{item.label}</h3>
                                    <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-secondary)' }}>{item.description}</p>
                                </div>
                            </div>
                        </Link>
                    ))}
                </div>
            </main>
        </div>
    );
}

export default MorePage;
