#!/bin/bash

# Script para iniciar o serviço WhatsApp Clone com PM2
# Este script deve ser executado no servidor Linux

# Diretório da aplicação
APP_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
cd "$APP_DIR"

# Verificar se o Node.js está instalado
if ! command -v node &> /dev/null; then
    echo "❌ Node.js não está instalado. Por favor, instale o Node.js primeiro."
    exit 1
fi

# Verificar a versão do Node.js
NODE_VERSION=$(node -v | cut -d 'v' -f 2)
NODE_MAJOR=$(echo $NODE_VERSION | cut -d '.' -f 1)
if [ "$NODE_MAJOR" -lt "14" ]; then
    echo "⚠️ Versão do Node.js ($NODE_VERSION) pode ser muito antiga. Recomendamos Node.js 14 ou superior."
    read -p "Deseja continuar mesmo assim? (s/n): " -n 1 -r
    echo
    if [[ ! $REPLY =~ ^[Ss]$ ]]; then
        exit 1
    fi
fi

# Verificar se o PM2 está instalado globalmente
if ! command -v pm2 &> /dev/null; then
    echo "PM2 não está instalado globalmente. Instalando..."
    npm install -g pm2
    
    # Verificar se a instalação foi bem-sucedida
    if ! command -v pm2 &> /dev/null; then
        echo "❌ Falha ao instalar PM2. Tente instalar manualmente: sudo npm install -g pm2"
        exit 1
    fi
fi

# Verificar se o diretório de logs existe
if [ ! -d "$APP_DIR/logs" ]; then
    echo "Criando diretório de logs..."
    mkdir -p "$APP_DIR/logs"
    chmod 755 "$APP_DIR/logs"
fi

# Verificar se o arquivo ecosystem.config.js existe
if [ ! -f "$APP_DIR/ecosystem.config.js" ]; then
    echo "❌ Arquivo ecosystem.config.js não encontrado!"
    exit 1
fi

# Parar qualquer instância anterior do aplicativo
echo "Verificando instâncias anteriores..."
if pm2 list | grep -q "whatsapp-clone"; then
    echo "Parando instância anterior do WhatsApp Clone..."
    pm2 stop whatsapp-clone
    pm2 delete whatsapp-clone
fi

# Iniciar a aplicação com PM2 usando o arquivo de configuração
echo "Iniciando WhatsApp Clone com PM2..."
pm2 start ecosystem.config.js

# Verificar se a aplicação foi iniciada corretamente
if ! pm2 list | grep -q "whatsapp-clone"; then
    echo "❌ Falha ao iniciar WhatsApp Clone com PM2!"
    exit 1
fi

# Configurar PM2 para iniciar automaticamente após reinicialização do servidor
echo "Configurando PM2 para iniciar automaticamente após reinicialização..."
pm2 startup

# Salvar a configuração atual do PM2
echo "Salvando configuração do PM2..."
pm2 save

# Verificar se o processo está rodando em modo detached
echo "Verificando modo detached..."
if pm2 show whatsapp-clone | grep -q "detached: true"; then
    echo "✅ Aplicação está rodando em modo detached (continuará após desconexão SSH)"
else
    echo "⚠️ Aplicação pode não estar configurada para continuar após desconexão SSH"
    echo "Tentando ajustar configuração..."
    pm2 stop whatsapp-clone
    pm2 delete whatsapp-clone
    
    # Modificar o arquivo ecosystem.config.js para garantir modo detached
    sed -i 's/detached: false/detached: true/g' ecosystem.config.js
    
    # Iniciar novamente
    pm2 start ecosystem.config.js
    pm2 save
fi

echo "=================================="
echo "🚀 WhatsApp Clone iniciado com PM2!"
echo "Para verificar o status: pm2 status"
echo "Para ver os logs: pm2 logs whatsapp-clone"
echo "Para monitorar: pm2 monit"
echo "=================================="