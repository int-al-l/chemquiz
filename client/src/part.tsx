// Pages that are loaded on demand, and a net under all pages: neither may leave an empty screen.
import {Component, useEffect, useState} from 'react';
import type {ComponentType, ReactNode} from 'react';
import {ApiError} from './api.ts';
import {Failed, Page, Waiting} from './ui.tsx';

/** After an update of the site an old tab asks for files that are gone. One reload brings the new version. */
function renew() {
  try {
    if (Date.now() - Number(sessionStorage.getItem('renewed')) < 60_000) return;
    sessionStorage.setItem('renewed', String(Date.now()));
  } catch { return; }
  location.reload();
}

/** `page` stands there until the part has come. A part without a page of its own (a window) says in `failed` what to do instead. */
export function onDemand<P extends object>(load: () => Promise<ComponentType<P>>, {page, failed}: {page?: () => {title: string; back: string}; failed?: (props: P) => void}) {
  let Ready: ComponentType<P> | undefined;
  return function Part(props: P) {
    const [, draw] = useState(0);
    const [lost, setLost] = useState(false);
    const get = () => {
      setLost(false);
      load().then((C) => { Ready = C; draw((n) => n + 1); }, () => {
        if (failed) return failed(props);
        if (navigator.onLine) renew();
        setLost(true);
      });
    };
    useEffect(() => {
      if (Ready) return;
      get();
      addEventListener('online', get);
      return () => removeEventListener('online', get);
    }, [!!Ready]);
    if (Ready) return <Ready {...props} />;
    return page ? <Page {...page()}>{lost ? <Failed again={get} error={navigator.onLine ? undefined : new ApiError(0, 'No connection')} /> : <Waiting slow />}</Page> : null;
  };
}

/** An error in one page leaves the way back to the others. */
export class Net extends Component<{at: string; children: ReactNode}, {broken: boolean}> {
  state = {broken: false};
  static getDerivedStateFromError() { return {broken: true}; }
  componentDidUpdate(before: {at: string}) { if (this.state.broken && before.at !== this.props.at) this.setState({broken: false}); }
  render() { return this.state.broken ? <Page title="" back="/"><Failed again={() => location.reload()} /></Page> : this.props.children; }
}
