import React from 'react';
export const Box = ({ title, children, className = '' }) => <section className={'ms-box ' + className} aria-label={title}>{title && <h2>{title}</h2>}{children}</section>;
