#!/bin/bash

# Script de instalação para o WhatsApp Clone no servidor Linux
# Este script instala as dependências necessárias e configura o ambiente

# Cores para saída no terminal
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[0;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Diretório da aplicação
APP_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
cd "$APP_DIR"

echo -e "${BLUE}==================================${NC}"
echo -e "${GREEN}🚀 Instalando WhatsApp Clone${NC}"
echo -e "${BLUE}==================================${NC}"

# Verificar se está rodando como root (sudo)
if [ "$(id -u)" -eq 0 ]; then
    echo -e "${YELLOW}⚠️ Você está executando este script como root (sudo).${NC}"
    echo -e "${YELLOW}⚠️ Isso pode causar problemas de permissão. Recomendamos executar sem sudo.${NC}"
    read -p "Deseja continuar mesmo assim? (s/n): " -n 1 -r
    echo
    if [[ ! $REPLY =~ ^[Ss]$ ]]; then
        exit 1
    fi
fi

# Verificar se o Node.js está instalado
if ! command -v node &> /dev/null; then
    echo -e "${RED}❌ Node.js não encontrado. Por favor, instale o Node.js antes de continuar.${NC}"
    echo -e "${YELLOW}Recomendamos usar o NVM para instalar o Node.js:${NC}"
    echo -e "${BLUE}curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.39.3/install.sh | bash${NC}"
    echo -e "${BLUE}nvm install 16${NC}"
    exit 1
fi

# Verificar versão do Node.js
NODE_VERSION=$(node -v)
NODE_MAJOR=$(echo $NODE_VERSION | cut -d 'v' -f 2 | cut -d '.' -f 1)
echo -e "${GREEN}✅ Node.js encontrado: ${BLUE}$NODE_VERSION${NC}"

# Verificar se a versão do Node.js é adequada
if [ "$NODE_MAJOR" -lt "14" ]; then
    echo -e "${YELLOW}⚠️ Versão do Node.js ($NODE_VERSION) pode ser muito antiga. Recomendamos Node.js 14 ou superior.${NC}"
    read -p "Deseja continuar mesmo assim? (s/n): " -n 1 -r
    echo
    if [[ ! $REPLY =~ ^[Ss]$ ]]; then
        exit 1
    fi
fi

# Verificar se o npm está instalado
if ! command -v npm &> /dev/null; then
    echo -e "${RED}❌ npm não encontrado. Por favor, reinstale o Node.js com npm.${NC}"
    exit 1
fi

# Verificar se o diretório node_modules já existe
if [ -d "$APP_DIR/node_modules" ]; then
    echo -e "${YELLOW}⚠️ Diretório node_modules já existe.${NC}"
    read -p "Deseja reinstalar as dependências? (s/n): " -n 1 -r
    echo
    if [[ $REPLY =~ ^[Ss]$ ]]; then
        echo -e "${BLUE}🔄 Limpando cache do npm...${NC}"
        npm cache clean --force
        echo -e "${BLUE}🗑️ Removendo node_modules...${NC}"
        rm -rf node_modules
    else
        echo -e "${GREEN}✅ Mantendo node_modules existente.${NC}"
    fi
fi

# Instalar dependências do projeto
echo -e "${BLUE}📦 Instalando dependências do projeto...${NC}"
npm install

if [ $? -ne 0 ]; then
    echo -e "${YELLOW}⚠️ Houve problemas na instalação das dependências.${NC}"
    echo -e "${YELLOW}⚠️ Tentando novamente com --no-optional...${NC}"
    npm install --no-optional
    
    if [ $? -ne 0 ]; then
        echo -e "${RED}❌ Falha na instalação das dependências. Verifique os erros acima.${NC}"
        exit 1
    fi
fi

# Instalar PM2 globalmente
echo -e "${BLUE}📦 Instalando PM2 globalmente...${NC}"
npm install -g pm2

if [ $? -ne 0 ]; then
    echo -e "${YELLOW}⚠️ Falha ao instalar PM2 globalmente. Tentando com sudo...${NC}"
    sudo npm install -g pm2
    
    if [ $? -ne 0 ]; then
        echo -e "${RED}❌ Falha na instalação do PM2. Tente manualmente: sudo npm install -g pm2${NC}"
        exit 1
    fi
fi

# Verificar se o PM2 foi instalado corretamente
if ! command -v pm2 &> /dev/null; then
    echo -e "${RED}❌ PM2 não foi instalado corretamente. Verifique o PATH ou instale manualmente.${NC}"
    exit 1
fi

# Criar diretório de logs
echo -e "${BLUE}📁 Criando diretório de logs...${NC}"
mkdir -p "$APP_DIR/logs"
chmod 755 "$APP_DIR/logs"

# Criar diretório de uploads se não existir
if [ ! -d "$APP_DIR/uploads" ]; then
    echo -e "${BLUE}📁 Criando diretório de uploads...${NC}"
    mkdir -p "$APP_DIR/uploads"
    chmod 755 "$APP_DIR/uploads"
fi

# Dar permissão de execução aos scripts shell
echo -e "${BLUE}🔒 Configurando permissões dos scripts...${NC}"
chmod +x start.sh stop.sh

# Verificar se o arquivo ecosystem.config.js existe
if [ ! -f "$APP_DIR/ecosystem.config.js" ]; then
    echo -e "${RED}❌ Arquivo ecosystem.config.js não encontrado!${NC}"
    echo -e "${YELLOW}⚠️ Verifique se todos os arquivos necessários foram transferidos para o servidor.${NC}"
    exit 1
fi

# Verificar se o arquivo ws-proxy.js existe
if [ ! -f "$APP_DIR/ws-proxy.js" ]; then
    echo -e "${RED}❌ Arquivo ws-proxy.js não encontrado!${NC}"
    echo -e "${YELLOW}⚠️ Verifique se todos os arquivos necessários foram transferidos para o servidor.${NC}"
    exit 1
fi

# Verificar se já existe uma instância rodando no PM2
if pm2 list | grep -q "whatsapp-clone"; then
    echo -e "${YELLOW}⚠️ Já existe uma instância do WhatsApp Clone rodando no PM2.${NC}"
    read -p "Deseja parar e remover a instância existente? (s/n): " -n 1 -r
    echo
    if [[ $REPLY =~ ^[Ss]$ ]]; then
        echo -e "${BLUE}🛑 Parando e removendo instância existente...${NC}"
        pm2 delete whatsapp-clone
    else
        echo -e "${GREEN}✅ Mantendo instância existente.${NC}"
    fi
fi

echo -e "${BLUE}==================================${NC}"
echo -e "${GREEN}✅ Instalação concluída com sucesso!${NC}"
echo -e "${BLUE}==================================${NC}"
echo -e "${GREEN}Para iniciar o serviço, execute:${NC} ${BLUE}./start.sh${NC}"
echo -e "${GREEN}Para parar o serviço, execute:${NC} ${BLUE}./stop.sh${NC}"
echo -e "${GREEN}Para monitorar o serviço, execute:${NC} ${BLUE}pm2 monit${NC}"
echo -e "${BLUE}==================================${NC}"