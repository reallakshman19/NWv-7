import React from 'react';
import { recordObservation } from '../data/diagnosticsStore.js';
import { newId } from '../data/observability/contracts.js';
import { recoverOutdatedAppBuild, RouteChunkLoadError } from '../runtime/routeChunkRecovery.js';

const routeScopes=Object.freeze({'Main':'main','Insight':'insight','Quick Market info':'markets','Up Ahead':'up-ahead','My Planner':'my-planner','More':'more','Weather':'weather','Hub':'tech-social','Newspaper':'newspaper','Settings':'settings','Refresh':'refresh','Following':'following','Topic Detail':'following','Data Health':'data-health'});
function observeRoute(label,ok,code){
 const scopeId=Object.hasOwn(routeScopes,label)?routeScopes[label]:null;
 if(!scopeId)return;
 const spanId=newId('render');
 recordObservation({moduleId:'application',operation:'route-render',scopeId,stage:'render',traceId:spanId,runId:spanId,spanId,outcome:ok?'success':'failed',usable:ok,reasonCodes:ok?[]:[code]});
}
function areArraysDifferent(a = [], b = []) {
  if (a.length !== b.length) return true;
  return a.some((value, index) => !Object.is(value, b[index]));
}

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);

    this.state = {
      hasError: false,
      error: null,
      errorInfo: null,
    };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      error,
    };
  }

  componentDidCatch(error, errorInfo) {
    const label = this.props.label || 'unknown';

    this.setState({ errorInfo });
    // Only allowlisted route scope, never persist private labels or stack traces.
    observeRoute(label,false,error instanceof RouteChunkLoadError?'APP-04':'APP-02');

    if (import.meta.env.DEV) {
      console.error('[ErrorBoundary]', {
        label,
        message: error?.message || String(error),
        stack: error?.stack,
        componentStack: errorInfo?.componentStack,
      });
    } else {
      console.error('[ErrorBoundary] Application view unavailable.');
    }
    if (!this.props.silent && error instanceof RouteChunkLoadError) void recoverOutdatedAppBuild();
  }

  componentDidMount(){if(!this.state.hasError)observeRoute(this.props.label,true);}

  componentDidUpdate(prevProps,prevState) {
    if(prevState.hasError&&!this.state.hasError)observeRoute(this.props.label,true);
    if (
      this.state.hasError &&
      areArraysDifferent(prevProps.resetKeys || [], this.props.resetKeys || [])
    ) {
      this.reset();
    }
  }

  reset = () => {
    this.setState({
      hasError: false,
      error: null,
      errorInfo: null,
    });

    if (typeof this.props.onReset === 'function') {
      this.props.onReset();
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    if(this.props.silent)return null;
    const label = this.props.label || 'Page';
    const chunkLoadFailed = this.state.error instanceof RouteChunkLoadError;
    const errorMessage = chunkLoadFailed
      ? 'Reload this page to try again. If you are offline, reconnect first.'
      : 'This view could not load. Try again.';

    return (
      <div
        className="error-boundary"
        role="alert"
        style={{
          padding: '24px 16px',
          textAlign: 'center',
          color: '#9CA5B0',
          fontFamily: 'system-ui, sans-serif',
        }}
      >
        <div style={{ fontSize: '2rem', marginBottom: '8px' }}>⚠️</div>

        <strong style={{ color: '#D0D7DE' }}>
          {label} encountered an error
        </strong>

        <p style={{ fontSize: 'var(--type-small)', marginTop: '8px' }}>
          {errorMessage}
        </p>

        <button
          type="button"
          onClick={chunkLoadFailed ? () => window.location.reload() : this.reset}
          style={{
            marginTop: '12px',
            padding: '6px 16px',
            borderRadius: '8px',
            border: '1px solid rgba(48,54,61,0.65)',
            background: 'rgba(18,23,30,0.6)',
            color: '#D0D7DE',
            cursor: 'pointer',
            fontSize: 'var(--type-small)',
          }}
        >
          {chunkLoadFailed ? 'Reload page' : 'Retry'}
        </button>
      </div>
    );
  }
}
