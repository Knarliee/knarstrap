'use strict';

let state = { found: false };

function draw() {
  const n = state || {};
  document.getElementById('title').textContent = n.found ? n.title || 'Unknown song' : 'Nothing playing';
  document.getElementById('artist').textContent = n.found ? n.artist || n.album || '' : 'Open Spotify and play a song';
  document.getElementById('toggle').textContent = n.found && n.playing ? '⏸' : '▶';
}

window.overlayApi.onState((s) => {
  state = s || { found: false };
  draw();
});

document.getElementById('prev').addEventListener('click', () => window.overlayApi.command('prev'));
document.getElementById('toggle').addEventListener('click', () => window.overlayApi.command('toggle'));
document.getElementById('next').addEventListener('click', () => window.overlayApi.command('next'));
document.getElementById('close').addEventListener('click', () => window.overlayApi.hide());

draw();
