import React from 'react';

/**
 * Buttons at the end of a long page that jump to its sections.
 */
const SectionNavigator = ({ sections }) => {
    const scrollToSection = (id) => {
        const element = document.getElementById(id);
        if (element) {
            // Offset for sticky header
            const headerOffset = 80;
            const elementPosition = element.getBoundingClientRect().top;
            const offsetPosition = elementPosition + window.pageYOffset - headerOffset;

            window.scrollTo({
                top: offsetPosition,
                behavior: "smooth"
            });
        }
    };

    if (!sections || sections.length === 0) return null;

    return (
        <nav className="section-navigator" aria-label="Sections on this page">
            {sections.map(({ id, icon, label }) => (
                <button
                    key={id}
                    className="section-navigator__btn"
                    onClick={() => scrollToSection(id)}
                    title={label}
                >
                    <span className="section-navigator__icon" aria-hidden="true">{icon}</span>
                    <span>{label}</span>
                </button>
            ))}
        </nav>
    );
};

export default SectionNavigator;
