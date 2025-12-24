#!/usr/bin/env node
'use strict';

const { spawn } = require('child_process');
const path = require('path');
const os = require('os');
const fs = require('fs');

const args = process.argv.slice(2);
let token = '';

const tokenFlagIndex = args.findIndex((arg) => arg === '--token' || arg === '-t');
if (tokenFlagIndex !== -1) {
  token = args[tokenFlagIndex + 1] ?? '';
} else if (args[0] && !args[0].startsWith('-')) {
  token = args[0];
}

const scriptDir = __dirname;
const serverDir = path.resolve(scriptDir, '..', 'server');
const configPath = path.resolve(os.homedir(), '.cloudflared', 'config.yml');
const hasConfig = fs.existsSync(configPath);
const isWindows = os.platform() === 'win32';

function waitForSpawn(child) {
  return new Promise((resolve, reject) => {
    child.once('spawn', resolve);
    child.once('error', reject);
  });
}

function startDetached(command, commandArgs, options = {}) {
  const child = spawn(command, commandArgs, {
    detached: true,
    stdio: 'ignore',
    ...options,
  });
  return waitForSpawn(child)
    .then(() => {
      child.unref();
    })
    .catch((error) => {
      throw new Error(`Failed to start ${command}: ${error.message}`);
    });
}

function checkProcess(pattern, options = {}) {
  const { exact = false } = options;
  const args = exact ? ['-x', pattern] : ['-f', pattern];
  return new Promise((resolve) => {
    const child = spawn('pgrep', args);
    child.on('close', (code) => {
      resolve(code === 0);
    });
    child.on('error', () => {
      resolve(false);
    });
  });
}

function runPowerShell() {
  return new Promise((resolve, reject) => {
    const psScript = path.resolve(scriptDir, 'start-traffic.ps1');
    const psArgs = ['-ExecutionPolicy', 'Bypass', '-File', psScript];
    if (token) {
      psArgs.push('-Token', token);
    }
    const child = spawn('powershell', psArgs, { stdio: 'inherit' });
    child.on('error', (error) => {
      reject(new Error(`Failed to launch PowerShell script: ${error.message}`));
    });
    child.on('close', (code) => {
      if (code && code !== 0) {
        reject(new Error(`PowerShell script exited with code ${code}`));
      } else {
        resolve();
      }
    });
  });
}

async function ensureCloudflared() {
  const running = await checkProcess('cloudflared', { exact: true });
  if (running) {
    console.log('cloudflared already running.');
    return;
  }
  const args = ['tunnel', 'run'];
  if (hasConfig) {
    args.unshift('--config', configPath);
  }
  if (token) {
    args.push('--token', token);
  }
  await startDetached('cloudflared', args);
  console.log('Started cloudflared tunnel.');
}

async function ensureServer() {
  const running = await checkProcess('traffic-light-server.js');
  if (running) {
    console.log('Traffic-light server already running.');
    return;
  }
  await startDetached('npm', ['start', '--prefix', serverDir], {
    env: process.env,
  });
  console.log('Started traffic-light server.');
}

(async () => {
  try {
    if (isWindows) {
      await runPowerShell();
      return;
    }
    await ensureCloudflared();
    await ensureServer();
    console.log('cloudflared (if not already running) and server started in background.');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
})();
