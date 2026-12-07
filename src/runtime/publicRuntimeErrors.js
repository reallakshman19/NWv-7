// React's default handlers print raw Error objects. Keep ordinary developer
// behavior in development; production callbacks use stable, non-sensitive labels.
export function publicReactErrorOptions(logger = console) {
  return {
    onCaughtError: () => logger.error('Application view could not render.'),
    onUncaughtError: () => logger.error('Application rendering stopped. Please reload.'),
    onRecoverableError: () => logger.warn('Application rendering recovered.'),
  };
}

export function reportStartupFailure(error, production, logger = console) {
  if (production) logger.error('Application failed to start. Please reload.');
  else logger.error('Critical Application Failure:', error);
}
