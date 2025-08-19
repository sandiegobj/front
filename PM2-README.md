# Executando WhatsApp Clone com PM2

Este documento explica como usar o PM2 para manter o serviço WhatsApp Clone rodando em segundo plano no servidor Linux, mesmo após fechar a conexão SSH.

## O que é PM2?

PM2 é um gerenciador de processos para aplicações Node.js que permite:

- Manter aplicações rodando em segundo plano
- Reiniciar automaticamente em caso de falhas
- Iniciar automaticamente após reinicialização do servidor
- Gerenciar logs e monitorar recursos

## Instalação

O PM2 já está instalado como dependência de desenvolvimento neste projeto. Para instalá-lo globalmente no servidor Linux (recomendado), execute:

```bash
npm install -g pm2
```

## Scripts Disponíveis

Foram criados scripts para facilitar o uso do PM2:

### No package.json

```bash
# Iniciar a aplicação com PM2
npm run pm2:start

# Parar a aplicação
npm run pm2:stop

# Reiniciar a aplicação
npm run pm2:restart

# Verificar status
npm run pm2:status

# Ver logs
npm run pm2:logs

# Monitorar em tempo real
npm run pm2:monitor
```

### Scripts Shell

Também foram criados scripts shell para uso direto no servidor Linux:

```bash
# Dar permissão de execução aos scripts
chmod +x start.sh stop.sh

# Iniciar o serviço
./start.sh

# Parar o serviço
./stop.sh
```

## Configuração

A configuração do PM2 está no arquivo `ecosystem.config.js`. Principais configurações:

- **autorestart**: Reinicia automaticamente em caso de falha
- **detached**: Mantém o processo rodando mesmo após fechar a conexão SSH
- **max_memory_restart**: Reinicia se o uso de memória exceder 1GB
- **max_restarts**: Número máximo de reinicializações em caso de falhas (20)
- **restart_delay**: Atraso entre reinicializações (3000ms)
- **min_uptime**: Tempo mínimo que o aplicativo deve estar em execução para ser considerado iniciado com sucesso (30s)
- **kill_timeout**: Tempo de espera antes de forçar o encerramento do processo (10s)
- **wait_ready**: Aguarda o sinal 'ready' do processo antes de considerar iniciado
- **listen_timeout**: Tempo máximo de espera pelo sinal 'ready' (30s)
- **cron_restart**: Reinicia automaticamente às 3h da manhã todos os dias

## Melhorias Implementadas

Foram implementadas várias melhorias para garantir a estabilidade do serviço:

### No WebSocket (ws-proxy.js)

1. **Tratamento de Erros Não Capturados**:
   - Captura e registra erros não tratados sem encerrar o processo
   - Implementa tratamento para rejeições de promessas não tratadas

2. **Reconexão Automática**:
   - Implementa backoff exponencial para tentativas de reconexão
   - Após atingir o número máximo de tentativas, continua tentando com intervalo maior
   - Tenta login e atualização de token antes de reconectar

3. **Detecção de Problemas de Conexão**:
   - Verifica regularmente o estado da conexão WebSocket
   - Implementa mecanismo de ping/pong para detectar conexões inativas
   - Verifica inatividade a cada 10 minutos e força reconexão se necessário

4. **Encerramento Gracioso**:
   - Implementa tratamento para o sinal SIGTERM
   - Fecha conexões de forma ordenada antes de encerrar o processo

### No PM2 (ecosystem.config.js)

1. **Configurações de Estabilidade**:
   - Aumentado o número máximo de reinicializações
   - Ajustado o tempo mínimo de execução para considerar iniciado com sucesso
   - Configurado atraso entre reinicializações

2. **Gerenciamento de Memória**:
   - Configurado limite de memória para reinicialização automática
   - Adicionadas opções de Node.js para otimizar uso de memória

3. **Rotação de Logs**:
   - Configurada rotação automática de arquivos de log
   - Definido tamanho máximo e número de arquivos de backup

## Uso no Servidor Linux

### Primeira Execução

1. Faça upload dos arquivos para o servidor Linux
2. Conecte-se via SSH ao servidor
3. Navegue até o diretório do projeto
4. Execute o script de inicialização:

```bash
chmod +x start.sh
./start.sh
```

Este script irá:
- Verificar se o Node.js está instalado e sua versão
- Verificar se o PM2 está instalado globalmente
- Parar qualquer instância anterior do aplicativo
- Iniciar a aplicação com PM2
- Configurar o PM2 para iniciar automaticamente após reinicialização do servidor
- Verificar se o processo está rodando em modo detached

### Verificar Status

```bash
pm2 status
```

### Ver Logs

```bash
pm2 logs whatsapp-clone
```

### Monitorar em Tempo Real

```bash
pm2 monit
```

## Após Reinicialização do Servidor

O PM2 foi configurado para iniciar automaticamente após a reinicialização do servidor. Se isso não ocorrer, execute:

```bash
pm2 resurrect
```

## Solução de Problemas

### Aplicação não inicia após reinicialização

```bash
pm2 startup
pm2 save
```

### Verificar logs de erro

```bash
cat logs/error.log
```

### Reiniciar manualmente

```bash
pm2 restart whatsapp-clone
```

### Problemas de Conexão WebSocket

Se o WebSocket apresentar problemas de conexão:

1. Verifique os logs para identificar o problema:
   ```bash
   pm2 logs whatsapp-clone
   ```

2. Verifique se o servidor está acessível:
   ```bash
   ping servidor.exemplo.com
   ```

3. Reinicie o serviço:
   ```bash
   pm2 restart whatsapp-clone
   ```

4. Se o problema persistir, verifique as configurações de rede e firewall.

### Desconexões Frequentes

Se ocorrerem desconexões frequentes:

1. Verifique a estabilidade da conexão de rede
2. Aumente o valor de `maxReconnectAttempts` no arquivo `ws-proxy.js` se necessário
3. Ajuste os intervalos de ping/pong para valores maiores

## Conclusão

Com o PM2 e as melhorias implementadas, o serviço WhatsApp Clone continuará rodando em segundo plano mesmo após fechar a conexão SSH, será reiniciado automaticamente em caso de falhas ou após reinicialização do servidor, e tentará reconectar automaticamente em caso de problemas de conexão WebSocket.