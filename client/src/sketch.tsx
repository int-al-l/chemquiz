import {createRoot} from 'react-dom/client';
import type {Ketcher} from 'ketcher-core';
import {Editor} from 'ketcher-react';
import {StandaloneStructServiceProvider} from 'ketcher-standalone';
import 'ketcher-react/dist/index.css';

// A separate document confines Ketcher shortcuts, styles and workers to the editor.
declare global {
  interface Window { sketchReady?: Promise<Ketcher> }
}
window.sketchReady = new Promise((resolve, reject) => {
  createRoot(document.getElementById('root')!).render(
    <Editor staticResourcesUrl="" disableMacromoleculesEditor
      structServiceProvider={new StandaloneStructServiceProvider()}
      errorHandler={(message) => { reject(new Error(message)); console.error(message); }}
      onInit={resolve} />,
  );
});
