// PM2: pm2 start deploy/ecosystem.config.js && pm2 save
module.exports = {
  apps: [
    {
      name: 'jobjob-api',
      script: 'server.js',
      cwd: '/var/www/jobjob-api',
      instances: 1,
      exec_mode: 'fork',
      max_memory_restart: '400M',
      env: { NODE_ENV: 'production' },
      error_file: '/var/log/jobjob/api.err.log',
      out_file: '/var/log/jobjob/api.out.log',
      time: true,
    },
  ],
};
