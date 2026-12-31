'use strict';

const params = new URLSearchParams(window.location.search);
const sub = params.get('sub');
if (sub) document.getElementById('sub').textContent = sub;
