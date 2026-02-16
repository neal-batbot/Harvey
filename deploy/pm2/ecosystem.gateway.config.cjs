module.exports = {
  apps: [
    {
      name: "harvey-gateway",
      cwd: "/opt/harvey",
      script: "bun",
      args: "run harvey:api:prod",
      env: {
        NODE_ENV: "production",
        HARVEY_API_PORT: "8787",
        USE_CORE_SERVICE: "true",
      },
      autorestart: true,
      max_restarts: 10,
      min_uptime: "10s",
      out_file: "/var/log/harvey/gateway.out.log",
      error_file: "/var/log/harvey/gateway.err.log",
    },
  ],
}
