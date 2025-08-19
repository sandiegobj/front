#!/bin/bash

# Script para parar o serviço WhatsApp Clone com PM2
# Este script deve ser executado no servidor Linux

# Diretório da aplicação
APP_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
cd "$APP_DIR"

# Verificar se o PM2 está instalado
if ! command -v pm2 &> /dev/null; then
    echo "❌ PM2 não está instalado. Nada a fazer."
    exit 1
fi

# Verificar se o processo está rodando
if ! pm2 list | grep -q "whatsapp-clone"; then
    echo "⚠️ WhatsApp Clone não está rodando no PM2."
    exit 0
fi

# Processar argumentos
FORCE_DELETE=false
if [ "$1" == "-f" ] || [ "$1" == "--force" ]; then
    FORCE_DELETE=true
fi

# Parar a aplicação com PM2
echo "🛑 Parando WhatsApp Clone..."
pm2 stop whatsapp-clone

# Verificar se o processo foi parado corretamente
if pm2 list | grep -q "whatsapp-clone" && pm2 list | grep -q "stopped"; then
    echo "✅ WhatsApp Clone parado com sucesso."
    
    # Se a opção de força foi especificada, remover o processo do PM2
    if [ "$FORCE_DELETE" = true ]; then
        echo "🗑️ Removendo WhatsApp Clone do PM2..."
        pm2 delete whatsapp-clone
        echo "✅ WhatsApp Clone removido do PM2."
    else
        echo "ℹ️ O processo continua na lista do PM2 em estado 'stopped'."
        echo "ℹ️ Para remover completamente, execute: ./stop.sh --force"
    fi
else
    # Se ainda estiver rodando, tentar forçar a parada
    if pm2 list | grep -q "whatsapp-clone" && pm2 list | grep -q "online"; then
        echo "⚠️ Não foi possível parar normalmente. Tentando forçar a parada..."
        pm2 delete whatsapp-clone
        
        if ! pm2 list | grep -q "whatsapp-clone"; then
            echo "✅ WhatsApp Clone forçadamente parado e removido."
        else
            echo "❌ Falha ao parar WhatsApp Clone. Verifique manualmente com: pm2 list"
        fi
    fi
fi

# Exibir status atual do PM2
echo "\n📊 Status atual do PM2:"
pm2 list

echo "\n=================================="
echo "🛑 Operação de parada concluída!"
echo "=================================="

echo "\nℹ️ Para reiniciar o serviço, execute: ./start.sh"
echo "ℹ️ Para monitorar os processos PM2: pm2 monit"