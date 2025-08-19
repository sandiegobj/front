module.exports = {
  apps: [{
    name: 'whatsapp-clone',
    script: 'ws-proxy.js',
    instances: 1,
    autorestart: true,
    watch: false,
    max_memory_restart: '1G',
    env: {
      NODE_ENV: 'production',
      // Variáveis de ambiente para melhorar a estabilidade da conexão
      NODE_OPTIONS: '--max-old-space-size=512 --max-http-header-size=16384 --no-warnings'
    },
    // Configurações para manter o aplicativo rodando
    exp_backoff_restart_delay: 100, // Atraso inicial para reinicialização (ms)
    max_restarts: 20, // Aumentado o número máximo de reinicializações em caso de falha
    min_uptime: '30s', // Aumentado o tempo mínimo para considerar iniciado com sucesso
    restart_delay: 3000, // Atraso entre reinicializações (ms)
    // Logs
    log_date_format: 'YYYY-MM-DD HH:mm:ss',
    error_file: 'logs/error.log',
    out_file: 'logs/output.log',
    merge_logs: true,
    // Rotação de logs para evitar arquivos muito grandes
    log_type: 'json',
    max_logs: 30, // Manter logs por 30 dias
    // Configurações para manter o aplicativo rodando mesmo após desconexão SSH
    detached: true,
    kill_timeout: 10000, // Aumentado o tempo para aguardar antes de forçar o encerramento
    wait_ready: true, // Aguardar sinal 'ready' do processo
    listen_timeout: 30000, // Tempo para aguardar o processo iniciar (ms)
    // Configurações específicas para Linux
    exec_mode: 'fork', // Modo de execução (fork ou cluster)
    pid_file: 'logs/app.pid', // Arquivo para armazenar o PID do processo
    cron_restart: '0 3 * * *', // Reiniciar automaticamente às 3h da manhã todos os dias
    // Configurações adicionais para melhorar a estabilidade
    node_args: '--max-old-space-size=512', // Limitar uso de memória
    ignore_watch: ['node_modules', 'logs', '.git'], // Ignorar mudanças nestes diretórios
    // Tratamento de sinais para encerramento gracioso
    kill_signal: 'SIGTERM',
    shutdown_with_message: true, // Permitir que o processo envie mensagem antes de encerrar
  }]
};