// Frostbound: σημείο εκκίνησης.
import './ui/style.css';
import { startApp } from './app.js';

startApp().catch((e) => {
  console.error('[frostbound] αποτυχία εκκίνησης', e);
  const d = document.createElement('div');
  d.style.cssText = 'position:fixed;inset:0;display:flex;align-items:center;justify-content:center;color:#e6ecf2;font-family:Georgia,serif;background:#05070a';
  d.textContent = 'Κάτι πήγε στραβά. Κλείσε και ξανάνοιξε την εφαρμογή.';
  document.body.appendChild(d);
});
