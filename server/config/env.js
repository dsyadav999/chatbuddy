import dotenv from 'dotenv';

// Load variables from .env file into process.env
dotenv.config();

function getCliPort() {
  const idx = process.argv.indexOf('--port');
  if (idx !== -1 && process.argv[idx + 1]) {
    const parsed = Number(process.argv[idx + 1]);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return null;
}

const env = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: getCliPort() || Number(process.env.PORT) || 3000,
};

export default env;
