const axios = require('axios');
const WebSocket = require('ws');
const http = require('http');
const fs = require('fs');
const fsExtra = require('fs-extra');
const path = require('path');
const multer = require('multer');
const { v4: uuidv4 } = require('uuid');
const url = require('url');

const PHONE_NUMBER = '553140032919';
const PASSWORD = '=Cx|LTU)RG26?o2{pk4Z8maU]a:3?1F_8#ucH4.^xc]hjDkrrs';
const LOGIN_URL = 'http://18.221.167.149:9090/login';
const WS_URL = 'ws://18.221.167.149:3000/messenger';
const SEND_URL = 'http://18.221.167.149:3000/send';
const API_BASE = 'http://18.221.167.149:9090';

let wsExternal = null;
let browserClients = [];
let token = null;
let reconnectInterval = null;

// Configuração do multer para upload de arquivos
const UPLOAD_DIR = path.join(__dirname, 'uploads');

// Garantir que o diretório de uploads exista
fsExtra.ensureDirSync(UPLOAD_DIR);

// Configuração do storage para o multer
const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        cb(null, UPLOAD_DIR);
    },
    filename: function (req, file, cb) {
        // Gerar um nome único para o arquivo usando UUID
        const uniqueFilename = `${uuidv4()}-${file.originalname}`;
        cb(null, uniqueFilename);
    }
});

// Configuração do multer
const upload = multer({
    storage: storage,
    limits: {
        fileSize: 50 * 1024 * 1024, // Limite de 50MB
    }
});

// Função para login e obtenção do token
async function login() {
    try {
        console.log('Realizando login...');
        const response = await axios.post(LOGIN_URL, {
            phone_number: PHONE_NUMBER,
            password: PASSWORD
        }, { 
            headers: { 'Content-Type': 'application/json' },
            timeout: 10000
        });
        
        console.log('Resposta do login:', JSON.stringify(response.data, null, 2));
        
        // Verificar diferentes formatos possíveis de token na resposta
        if (response.data && response.data.jwt) {
            console.log('Login realizado com sucesso! (formato jwt)');
            return response.data.jwt;
        } else if (response.data && response.data.login_token) {
            console.log('Login realizado com sucesso! (formato login_token)');
            return response.data.login_token;
        } else if (response.data && response.data.token) {
            console.log('Login realizado com sucesso! (formato token)');
            return response.data.token;
        } else if (response.data && typeof response.data === 'string') {
            // Caso o token seja retornado diretamente como string
            console.log('Login realizado com sucesso! (formato string)');
            return response.data;
        } else {
            console.error('Estrutura da resposta:', response.data);
            throw new Error('Token não encontrado na resposta.');
        }
    } catch (error) {
        console.error('Erro no login:', error.message);
        if (error.response) {
            console.error('Status:', error.response.status);
            console.error('Data:', error.response.data);
        }
        throw error;
    }
}

// Função para buscar todas as conversas
async function getAllMessages() {
    try {
        const response = await axios.get(`${API_BASE}/api/message/all?phonenumber=${PHONE_NUMBER}`, {
            headers: {
                'PHONE-NUMBER': PHONE_NUMBER,
                'Authorization': `Bearer ${token}`
            },
            timeout: 10000
        });
        return response.data;
    } catch (error) {
        console.error('Erro ao buscar mensagens:', error.message);
        return [];
    }
}

// Função para buscar mensagens de um chat específico
async function getChatMessages(chatId) {
    try {
        const response = await axios.get(`${API_BASE}/api/message/chat?chat=${chatId}`, {
            headers: {
                'PHONE-NUMBER': PHONE_NUMBER,
                'Authorization': `Bearer ${token}`
            },
            timeout: 10000
        });
        return response.data;
    } catch (error) {
        console.error('Erro ao buscar chat:', error.message);
        return null;
    }
}

// Função para criar o payload da mensagem corretamente
function createMessagePayload(messageData, messageType = 'text') {
    // Tipos de mensagem suportados: text, image, file, audio, video
    switch (messageType) {
        case 'text':
            return {
                type: "text",
                text: messageData
            };
        case 'image':
            return {
                type: "image",
                originalUrl: messageData.originalUrl || messageData.url,
                previewUrl: messageData.previewUrl || messageData.url,
                caption: messageData.caption || ''
            };
        case 'file':
            return {
                type: "file",
                url: messageData.url,
                filename: messageData.filename || 'Arquivo'
            };
        case 'audio':
            return {
                type: "audio",
                url: messageData.url
            };
        case 'video':
            return {
                type: "video",
                url: messageData.url,
                caption: messageData.caption || ''
            };
        default:
            // Fallback para texto
            return {
                type: "text",
                text: typeof messageData === 'string' ? messageData : JSON.stringify(messageData)
            };
    }
}

// Função para enviar mensagem - ATUALIZADA
async function sendMessage(to, messageData, messageType = 'text') {
    try {
        const chatId = `${PHONE_NUMBER}-${to}`;
        
        // Criar o payload da mensagem conforme especificado
        const messagePayload = createMessagePayload(messageData, messageType);
        
        // Converter o payload para string JSON conforme esperado pelo servidor
        const data = {
            chat: chatId,
            from: PHONE_NUMBER,
            to: to,
            message: JSON.stringify(messagePayload), // Convertendo para string JSON
            sent: new Date().toISOString()
        };

        console.log('Enviando mensagem com payload:', JSON.stringify(data, null, 2));

        const response = await axios.post(SEND_URL, data, {
            headers: {
                'Content-Type': 'application/json',
                'PHONE-NUMBER': PHONE_NUMBER,
                'Authorization': `Bearer ${token}`
            },
            timeout: 10000
        });
        
        console.log('Resposta do envio:', response.data);
        return response.data;
    } catch (error) {
        console.error('Erro ao enviar mensagem:', error.message);
        if (error.response) {
            console.error('Status:', error.response.status);
            console.error('Data:', error.response.data);
        }
        throw error;
    }
}

// Função para determinar o tipo MIME do arquivo
function getMimeType(filePath) {
    const ext = path.extname(filePath).toLowerCase();
    const mimeTypes = {
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.png': 'image/png',
        '.gif': 'image/gif',
        '.webp': 'image/webp',
        '.mp3': 'audio/mpeg',
        '.mp4': 'video/mp4',
        '.webm': 'video/webm',
        '.pdf': 'application/pdf',
        '.doc': 'application/msword',
        '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        '.xls': 'application/vnd.ms-excel',
        '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        '.ppt': 'application/vnd.ms-powerpoint',
        '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        '.txt': 'text/plain',
        '.zip': 'application/zip',
        '.rar': 'application/x-rar-compressed',
        '.7z': 'application/x-7z-compressed',
        '.tar': 'application/x-tar',
        '.gz': 'application/gzip'
    };
    return mimeTypes[ext] || 'application/octet-stream';
}

// Armazenamento local para mensagens excluídas
const deletedMessages = {
    chats: new Set(), // Chats completamente excluídos
    messages: new Set() // IDs de mensagens individuais excluídas
};

// Caminho para o arquivo de persistência
const persistPath = path.join(__dirname, 'deleted_messages.json');

// Função para persistir mensagens excluídas
function persistDeletedMessages() {
    try {
        const dataToSave = {
            messages: Array.from(deletedMessages.messages),
            chats: Array.from(deletedMessages.chats)
        };
        
        fs.writeFile(persistPath, JSON.stringify(dataToSave, null, 2), 'utf8', (err) => {
            if (err) {
                console.error('Erro ao salvar mensagens excluídas:', err);
            } else {
                console.log(`Salvas ${deletedMessages.messages.size} mensagens excluídas e ${deletedMessages.chats.size} chats excluídos`);
            }
        });
    } catch (error) {
        console.error('Erro ao persistir mensagens excluídas:', error);
    }
}

// Carregar mensagens excluídas do arquivo se existir
try {
    if (fs.existsSync(persistPath)) {
        const savedData = JSON.parse(fs.readFileSync(persistPath, 'utf8'));
        if (savedData.messages && Array.isArray(savedData.messages)) {
            savedData.messages.forEach(id => deletedMessages.messages.add(id));
        }
        if (savedData.chats && Array.isArray(savedData.chats)) {
            savedData.chats.forEach(id => deletedMessages.chats.add(id));
        }
        console.log(`Carregadas ${deletedMessages.messages.size} mensagens excluídas e ${deletedMessages.chats.size} chats excluídos`);
    }
} catch (error) {
    console.error('Erro ao carregar mensagens excluídas:', error);
}

// Função para verificar se um chat foi excluído
function isChatDeleted(chatId) {
    return deletedMessages.chats.has(chatId);
}

// Função para verificar se uma mensagem foi excluída
function isMessageDeleted(messageId) {
    return deletedMessages.messages.has(messageId);
}

// Função para filtrar mensagens excluídas
function filterDeletedMessages(messages) {
    if (!messages) return [];
    return messages.filter(msg => !isMessageDeleted(msg.id));
}

// Servidor HTTP
const server = http.createServer(async (req, res) => {
    // CORS headers
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, PHONE-NUMBER');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    
    // Permitir incorporação em iframes de qualquer origem
    // Removendo X-Frame-Options para permitir incorporação
    // res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    
    // Configurar Content-Security-Policy para permitir incorporação em iframes
    res.setHeader('Content-Security-Policy', "frame-ancestors *");

    if (req.method === 'OPTIONS') {
        res.writeHead(200);
        res.end();
        return;
    }

    if (req.url === '/' || req.url === '/index.html') {
        fs.readFile(path.join(__dirname, 'index.html'), (err, data) => {
            if (err) {
                res.writeHead(500);
                res.end('Erro interno do servidor');
                return;
            }
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(data);
        });
    } 
    else if (req.url === '/api/messages/all') {
        if (!token) {
            res.writeHead(503);
            res.end(JSON.stringify({ error: 'Token ainda não disponível' }));
            return;
        }
        
        try {
            const allMessages = await getAllMessages();
            
            // Filtrar chats excluídos
            const filteredMessages = allMessages.filter(chat => !isChatDeleted(chat.Chat));
            
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify(filteredMessages));
        } catch (error) {
            res.writeHead(500);
            res.end(JSON.stringify({ error: error.message }));
        }
    }
    else if (req.url.startsWith('/api/messages/chat/')) {
        if (!token) {
            res.writeHead(503);
            res.end(JSON.stringify({ error: 'Token ainda não disponível' }));
            return;
        }
        
        const chatId = req.url.replace('/api/messages/chat/', '');
        
        // Verificar se o chat foi excluído
        if (isChatDeleted(chatId)) {
            res.writeHead(404);
            res.end(JSON.stringify({ error: 'Chat não encontrado ou foi excluído' }));
            return;
        }
        
        try {
            const messages = await getChatMessages(chatId);
            
            // Filtrar mensagens excluídas
            const filteredMessages = messages ? messages.filter(msg => !isMessageDeleted(msg.id)) : [];
            
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify(filteredMessages));
        } catch (error) {
            res.writeHead(500);
            res.end(JSON.stringify({ error: error.message }));
        }
    }
    else if (req.url === '/api/send' && req.method === 'POST') {
        if (!token) {
            res.writeHead(503);
            res.end(JSON.stringify({ error: 'Token ainda não disponível' }));
            return;
        }

        let body = '';
        req.on('data', chunk => body += chunk);
        req.on('end', async () => {
            try {
                const data = JSON.parse(body);
                
                // Validar dados recebidos
                if (!data.to || !data.message) {
                    res.writeHead(400);
                    res.end(JSON.stringify({ error: 'Campos "to" e "message" são obrigatórios' }));
                    return;
                }
                
                // Usar messageType se fornecido, senão padrão 'text'
                const messageType = data.messageType || 'text';
                
                // Para manter compatibilidade com o código existente
                let messageData;
                
                if (messageType === 'text') {
                    // Se for mensagem de texto, enviar o texto diretamente
                    messageData = data.message;
                } else {
                    // Para outros tipos, verificar se já é um objeto ou tentar parsear
                    try {
                        messageData = typeof data.message === 'object' ? 
                            data.message : 
                            JSON.parse(data.message);
                    } catch (e) {
                        // Se não for possível parsear, usar como texto
                        messageData = data.message;
                        messageType = 'text';
                    }
                }
                
                const result = await sendMessage(data.to, messageData, messageType);
                res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
                res.end(JSON.stringify({ success: true, data: result }));
            } catch (error) {
                res.writeHead(500);
                res.end(JSON.stringify({ error: error.message }));
            }
        });
    }
    else if (req.url === '/api/status') {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ 
            token: !!token, 
            websocket: wsExternal ? wsExternal.readyState === WebSocket.OPEN : false,
            clients: browserClients.length,
            phoneNumber: PHONE_NUMBER
        }));
    }
    else if (req.url === '/send' && req.method === 'POST') {
        if (!token) {
            res.writeHead(503);
            res.end(JSON.stringify({ error: 'Token ainda não disponível' }));
            return;
        }

        let body = '';
        req.on('data', chunk => body += chunk);
        req.on('end', async () => {
            try {
                const data = JSON.parse(body);
                
                // Validar dados recebidos
                if (!data.to) {
                    res.writeHead(400);
                    res.end(JSON.stringify({ error: 'Campo "to" é obrigatório' }));
                    return;
                }
                
                // Verificar o tipo de mensagem
                const messageType = data.type || 'text';
                
                // Validar campos específicos por tipo
                let isValid = true;
                let errorMessage = '';
                
                switch (messageType) {
                    case 'text':
                        if (!data.text) {
                            isValid = false;
                            errorMessage = 'Campo "text" é obrigatório para mensagens de texto';
                        }
                        break;
                    case 'image':
                        if (!data.originalUrl) {
                            isValid = false;
                            errorMessage = 'Campo "originalUrl" é obrigatório para mensagens de imagem';
                        }
                        break;
                    case 'file':
                        if (!data.url) {
                            isValid = false;
                            errorMessage = 'Campo "url" é obrigatório para mensagens de arquivo';
                        }
                        break;
                    case 'audio':
                        if (!data.url) {
                            isValid = false;
                            errorMessage = 'Campo "url" é obrigatório para mensagens de áudio';
                        }
                        break;
                    case 'video':
                        if (!data.url) {
                            isValid = false;
                            errorMessage = 'Campo "url" é obrigatório para mensagens de vídeo';
                        }
                        break;
                    default:
                        isValid = false;
                        errorMessage = 'Tipo de mensagem inválido. Tipos suportados: text, image, file, audio, video';
                }
                
                if (!isValid) {
                    res.writeHead(400);
                    res.end(JSON.stringify({ error: errorMessage }));
                    return;
                }
                
                // Enviar a mensagem com o tipo correto
                // Para mensagens de texto, enviar o texto diretamente
                let messageData;
                if (messageType === 'text') {
                    messageData = data.text;
                } else {
                    // Para outros tipos, enviar o objeto completo
                    messageData = data;
                }
                
                const result = await sendMessage(data.to, messageData, messageType);
                res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
                res.end(JSON.stringify({ success: true, data: result }));
            } catch (error) {
                res.writeHead(500);
                res.end(JSON.stringify({ error: error.message }));
            }
        });
    }
    else if (req.url.startsWith('/uploads/')) {
        // Servir arquivos estáticos da pasta uploads
        const filePath = path.join(__dirname, req.url);
        fs.readFile(filePath, (err, data) => {
            if (err) {
                res.writeHead(404);
                res.end('Arquivo não encontrado');
                return;
            }
            const mimeType = getMimeType(filePath);
            res.writeHead(200, { 'Content-Type': mimeType });
            res.end(data);
        });
    }
    else if (req.url === '/api/upload' && req.method === 'POST') {
        if (!token) {
            res.writeHead(503);
            res.end(JSON.stringify({ error: 'Token ainda não disponível' }));
            return;
        }

        // Usar o multer para processar o upload
        const uploadSingle = upload.single('file');
        uploadSingle(req, res, function (err) {
            if (err) {
                console.error('Erro no upload:', err);
                res.writeHead(500);
                res.end(JSON.stringify({ error: err.message }));
                return;
            }

            if (!req.file) {
                res.writeHead(400);
                res.end(JSON.stringify({ error: 'Nenhum arquivo enviado' }));
                return;
            }

            // Obter o tipo de mídia do arquivo
            const mimeType = req.file.mimetype;
            const fileType = mimeType.split('/')[0]; // 'image', 'audio', 'video', etc.
            
            // Determinar o tipo de mensagem com base no tipo de mídia
            let messageType;
            if (fileType === 'image') {
                messageType = 'image';
            } else if (fileType === 'audio') {
                messageType = 'audio';
            } else if (fileType === 'video') {
                messageType = 'video';
            } else {
                messageType = 'file';
            }

            // Construir a URL do arquivo
            const protocol = req.headers['x-forwarded-proto'] || 'http';
            const host = req.headers.host;
            const fileUrl = `${protocol}://${host}/uploads/${req.file.filename}`;

            // Responder com as informações do arquivo
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({
                success: true,
                file: {
                    url: fileUrl,
                    originalName: req.file.originalname,
                    filename: req.file.filename,
                    size: req.file.size,
                    mimetype: req.file.mimetype,
                    type: messageType
                }
            }));
        });
    }
    else if (req.url === '/api/delete/chat' && req.method === 'POST') {
        let body = '';
        req.on('data', chunk => body += chunk);
        req.on('end', async () => {
            try {
                const data = JSON.parse(body);
                
                // Validar dados recebidos
                if (!data.chatId) {
                    res.writeHead(400);
                    res.end(JSON.stringify({ error: 'Campo "chatId" é obrigatório' }));
                    return;
                }
                
                // Adicionar o chat à lista de excluídos
                deletedMessages.chats.add(data.chatId);
                
                console.log(`Chat excluído: ${data.chatId}`);
                
                // Persistir alterações
                persistDeletedMessages();
                
                res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
                res.end(JSON.stringify({ 
                    success: true, 
                    message: 'Chat excluído com sucesso',
                    chatId: data.chatId
                }));
                
                // Notificar clientes sobre a exclusão
                broadcastToClients({
                    type: 'chat_deleted',
                    chatId: data.chatId,
                    timestamp: new Date().toISOString()
                });
                
            } catch (error) {
                res.writeHead(500);
                res.end(JSON.stringify({ error: error.message }));
            }
        });
    }
    else if (req.url === '/api/delete/message' && req.method === 'POST') {
        let body = '';
        req.on('data', chunk => body += chunk);
        req.on('end', async () => {
            try {
                const data = JSON.parse(body);
                
                // Validar dados recebidos
                if (!data.messageId) {
                    res.writeHead(400);
                    res.end(JSON.stringify({ error: 'Campo "messageId" é obrigatório' }));
                    return;
                }
                
                // Adicionar a mensagem à lista de excluídos
                deletedMessages.messages.add(data.messageId);
                
                console.log(`Mensagem excluída: ${data.messageId}`);
                
                // Persistir alterações
                persistDeletedMessages();
                
                res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
                res.end(JSON.stringify({ 
                    success: true, 
                    message: 'Mensagem excluída com sucesso',
                    messageId: data.messageId,
                    chatId: data.chatId
                }));
                
                // Notificar clientes sobre a exclusão
                if (data.chatId) {
                    broadcastToClients({
                        type: 'message_deleted',
                        messageId: data.messageId,
                        chatId: data.chatId,
                        timestamp: new Date().toISOString()
                    });
                }
                
            } catch (error) {
                res.writeHead(500);
                res.end(JSON.stringify({ error: error.message }));
            }
        });
    }
    else {
        res.writeHead(404);
        res.end('Página não encontrada');
    }
});

// WebSocket para o navegador
const wss = new WebSocket.Server({ server });

wss.on('connection', (client) => {
    console.log('Cliente conectado via WebSocket');
    browserClients.push(client);
    
    // Enviar status inicial
    client.send(JSON.stringify({ 
        type: 'status', 
        connected: !!token,
        timestamp: new Date().toISOString()
    }));

    client.on('close', () => {
        console.log('Cliente desconectado');
        browserClients = browserClients.filter(c => c !== client);
    });

    client.on('message', async (msg) => {
        try {
            const data = JSON.parse(msg);
            
            if (data.type === 'ping') {
                // Responder ao ping do cliente para manter a conexão ativa
                console.log('Ping recebido do cliente, enviando pong');
                client.send(JSON.stringify({ 
                    type: 'pong', 
                    timestamp: new Date().toISOString() 
                }));
            }
            else if (data.type === 'reconnect') {
                // Solicitação de reconexão do cliente
                console.log('Solicitação de reconexão recebida do cliente');
                
                // Tentar reconectar ao WebSocket externo
                if (wsExternal && wsExternal.readyState !== WebSocket.OPEN) {
                    try {
                        // Fechar conexão existente se estiver em estado diferente de CLOSED
                        if (wsExternal.readyState !== WebSocket.CLOSED) {
                            wsExternal.close();
                        }
                        
                        // Iniciar nova conexão
                        await connectExternalWS();
                        
                        // Informar o cliente sobre o resultado da reconexão
                        client.send(JSON.stringify({ 
                            type: 'reconnect_result', 
                            success: true,
                            timestamp: new Date().toISOString() 
                        }));
                    } catch (error) {
                        client.send(JSON.stringify({ 
                            type: 'reconnect_result', 
                            success: false,
                            error: error.message,
                            timestamp: new Date().toISOString() 
                        }));
                    }
                } else {
                    // WebSocket já está conectado ou não existe
                    client.send(JSON.stringify({ 
                        type: 'reconnect_result', 
                        success: wsExternal && wsExternal.readyState === WebSocket.OPEN,
                        message: wsExternal ? 'WebSocket já está conectado' : 'WebSocket não inicializado',
                        timestamp: new Date().toISOString() 
                    }));
                }
            }
            else if (data.type === 'send_message') {
                if (!token) {
                    client.send(JSON.stringify({ type: 'error', error: 'Token não disponível' }));
                    return;
                }
                
                try {
                    // Usar messageType se fornecido
                    const messageType = data.messageType || 'text';
                    
                    // Preparar os dados da mensagem com base no tipo
                    let messageData;
                    
                    if (messageType === 'text') {
                        // Para mensagens de texto, usar o texto diretamente
                        messageData = data.message;
                    } else {
                        // Para tipos avançados (imagem, arquivo, etc)
                        // Verificar se já é um objeto ou tentar parsear
                        try {
                            messageData = typeof data.message === 'object' ? 
                                data.message : 
                                JSON.parse(data.message);
                        } catch (e) {
                            // Se não for possível parsear, usar como texto
                            messageData = data.message;
                            messageType = 'text';
                        }
                    }
                    
                    // Enviar a mensagem com o tipo e dados corretos
                    const result = await sendMessage(data.to, messageData, messageType);
                    client.send(JSON.stringify({ 
                        type: 'message_sent', 
                        success: true, 
                        data: result,
                        timestamp: new Date().toISOString()
                    }));
                } catch (error) {
                    client.send(JSON.stringify({ 
                        type: 'error', 
                        error: error.message 
                    }));
                }
            }
            else if (data.type === 'get_messages') {
                if (!token) {
                    client.send(JSON.stringify({ type: 'error', error: 'Token não disponível' }));
                    return;
                }
                
                try {
                    const messages = await getAllMessages();
                    client.send(JSON.stringify({ 
                        type: 'all_messages', 
                        data: messages,
                        timestamp: new Date().toISOString()
                    }));
                } catch (error) {
                    client.send(JSON.stringify({ 
                        type: 'error', 
                        error: error.message 
                    }));
                }
            }
            else if (data.type === 'check_connection') {
                // Verificar o estado da conexão WebSocket externa
                const isConnected = wsExternal && wsExternal.readyState === WebSocket.OPEN;
                client.send(JSON.stringify({ 
                    type: 'connection_status', 
                    connected: isConnected,
                    timestamp: new Date().toISOString()
                }));
            }
        } catch (error) {
            console.error('Erro ao processar mensagem do cliente:', error.message);
        }
    });
});

// Broadcast para todos os clientes conectados
function broadcastToClients(message) {
    browserClients.forEach(client => {
        if (client.readyState === WebSocket.OPEN) {
            try {
                client.send(JSON.stringify(message));
            } catch (error) {
                console.error('Erro ao enviar mensagem para cliente:', error.message);
            }
        }
    });
}

// Variáveis para controle de ping/pong e reconexão
let lastPingTime = 0;
let lastPongTime = 0;
let pingInterval = null;
let pingTimeout = null;
let isWaitingForPong = false;
let reconnectAttempts = 0;
let maxReconnectAttempts = 10; // Reduzido de 20 para 10 para renovar o token mais frequentemente
let isReconnecting = false; // Controle para evitar múltiplas tentativas de reconexão simultâneas

// Conecta ao WebSocket externo
async function connectExternalWS() {
    try {
        console.log('Iniciando conexão com WebSocket externo...');
        
        // Limpar intervalos e timeouts existentes
        if (pingInterval) {
            clearInterval(pingInterval);
            pingInterval = null;
        }
        if (pingTimeout) {
            clearTimeout(pingTimeout);
            pingTimeout = null;
        }
        if (reconnectInterval) {
            clearTimeout(reconnectInterval);
            reconnectInterval = null;
        }
        
        // Resetar flags de estado
        isWaitingForPong = false;
        
        // Registrar tentativa de conexão em log
        try {
            if (!fs.existsSync('logs')) {
                fs.mkdirSync('logs', { recursive: true });
            }
            const logMessage = `[${new Date().toISOString()}] Iniciando conexão WebSocket - Tentativa: ${reconnectAttempts}/${maxReconnectAttempts}\n`;
            fs.appendFileSync('logs/connection.log', logMessage, { encoding: 'utf8' });
        } catch (logError) {
            console.error('Erro ao registrar log de conexão:', logError.message);
        }
        
        // Verificar e obter token se necessário
        if (!token) {
            console.log('Token não encontrado, realizando login...');
            token = await login();
            console.log('Login realizado com sucesso, token obtido');
        }

        console.log('Conectando ao WebSocket externo...');
        
        // Fechar qualquer conexão existente antes de criar uma nova
        if (wsExternal) {
            try {
                if (wsExternal.readyState !== WebSocket.CLOSED) {
                    console.log(`Fechando WebSocket existente (estado: ${['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED'][wsExternal.readyState]})`);
                    wsExternal.close(1000, 'Fechando antes de nova conexão');
                }
            } catch (closeError) {
                console.error('Erro ao fechar WebSocket existente:', closeError.message);
            }
            wsExternal = null;
        }
        
        // Criar nova instância de WebSocket com cabeçalhos de autenticação
        wsExternal = new WebSocket(WS_URL, {
            headers: {
                'PHONE-NUMBER': PHONE_NUMBER,
                'Authorization': `Bearer ${token}`,
                'User-Agent': 'WhatsApp-Clone/1.0',
                'Connection': 'keep-alive',
                'Pragma': 'no-cache',
                'Cache-Control': 'no-cache'
            },
            handshakeTimeout: 15000 // 15 segundos para timeout de handshake
        });
        
        // Definir timeout para a conexão inicial
        const connectionTimeout = setTimeout(() => {
            if (wsExternal && wsExternal.readyState === WebSocket.CONNECTING) {
                console.error('Timeout de conexão WebSocket atingido (15s)');
                try {
                    wsExternal.close(1000, 'Timeout de conexão');
                } catch (err) {
                    console.error('Erro ao fechar WebSocket após timeout:', err.message);
                }
                // Forçar reconexão
                handleConnectionFailure('Timeout de conexão inicial (15s)');
            }
        }, 15000); // 15 segundos

        wsExternal.on('open', () => {
            // Limpar o timeout de conexão
            if (connectionTimeout) {
                clearTimeout(connectionTimeout);
            }
            
            const now = Date.now();
            console.log('WebSocket externo conectado com sucesso!');
            
            // Registrar conexão bem-sucedida em log
            try {
                if (!fs.existsSync('logs')) {
                    fs.mkdirSync('logs', { recursive: true });
                }
                const logMessage = `[${new Date().toISOString()}] Conexão WebSocket estabelecida com sucesso após ${reconnectAttempts} tentativas\n`;
                fs.appendFileSync('logs/connection.log', logMessage, { encoding: 'utf8' });
            } catch (logError) {
                console.error('Erro ao registrar log de conexão bem-sucedida:', logError.message);
            }
            
            // Resetar contador de tentativas de reconexão e flag de reconexão
            const oldAttempts = reconnectAttempts;
            reconnectAttempts = 0;
            isReconnecting = false;
            
            // Atualizar timestamp de última atividade
            lastPingTime = now;
            lastPongTime = now;
            
            // Notificar clientes sobre a conexão bem-sucedida
            broadcastToClients({ 
                type: 'connection_status', 
                connected: true,
                timestamp: new Date().toISOString(),
                message: oldAttempts > 0 ? `Conexão restabelecida após ${oldAttempts} tentativas` : 'Conexão estabelecida com sucesso',
                reconnectAttempts: 0,
                maxReconnectAttempts: maxReconnectAttempts
            });
            console.log('Notificação de conexão enviada aos clientes');
            
            // Iniciar ping periódico para manter a conexão ativa
            startPingInterval();
        });

        wsExternal.on('message', (data) => {
            try {
                // Converter para string se for Buffer
                const message = Buffer.isBuffer(data) ? data.toString('utf8') : data;
                
                // Atualizar timestamp da última atividade para qualquer mensagem recebida
                // Isso ajuda a detectar se a conexão está ativa mesmo sem pongs específicos
                lastPongTime = Date.now();
                
                // Resetar flag de espera por pong, pois qualquer mensagem indica conexão ativa
                if (isWaitingForPong) {
                    isWaitingForPong = false;
                    console.log('Recebida mensagem enquanto aguardava pong, considerando conexão ativa');
                }
                
                // Verificar se é uma resposta de pong ou keep_alive em formato de texto simples
                if (message === 'pong' || 
                    (typeof message === 'string' && message.includes('pong')) || 
                    (typeof message === 'string' && message.includes('keep_alive'))) {
                    console.log('Recebido pong em formato de texto simples');
                    handlePong();
                    return;
                }
                
                // Tentar processar como JSON para mensagens estruturadas
                try {
                    // Limitar o log para evitar mensagens muito grandes
                    const logMessage = typeof message === 'string' ? 
                        (message.length > 100 ? message.substring(0, 100) + '...' : message) : 
                        'Objeto não-string';
                    console.log('Mensagem recebida:', logMessage);
                    
                    const parsedData = JSON.parse(message);
                    
                    // Verificar se é uma resposta de keep_alive ou pong em formato JSON
                    if (parsedData.type === 'pong' || 
                        parsedData.type === 'keep_alive' || 
                        parsedData.type === 'keep_alive_response' ||
                        parsedData.type === 'connection_check') {
                        console.log(`Recebido ${parsedData.type} em formato JSON`);
                        handlePong(parsedData); // Passar os dados para análise
                        return;
                    }
                    
                    // Verificar se a mensagem é de um chat excluído e reativá-lo se necessário
                    if (parsedData.chat && deletedMessages.chats.has(parsedData.chat)) {
                        console.log(`Reativando chat excluído: ${parsedData.chat} devido a nova mensagem`);
                        // Remover o chat da lista de excluídos
                        deletedMessages.chats.delete(parsedData.chat);
                        
                        // Notificar clientes sobre a reativação do chat
                        broadcastToClients({
                            type: 'chat_reactivated',
                            chatId: parsedData.chat,
                            timestamp: new Date().toISOString()
                        });
                        
                        // Persistir alterações
                        persistDeletedMessages();
                    }
                    
                    // Broadcast para todos os clientes do navegador
                    broadcastToClients({
                        type: 'new_message',
                        data: parsedData,
                        timestamp: new Date().toISOString()
                    });
                } catch (parseError) {
                    // Não é um erro crítico, apenas não é JSON válido
                    // Enviar como texto se não for JSON válido
                    console.log('Mensagem não-JSON recebida, enviando como texto');
                    broadcastToClients({
                        type: 'new_message',
                        data: { text: message },
                        timestamp: new Date().toISOString()
                    });
                }
            } catch (error) {
                console.error('Erro ao processar mensagem do WebSocket:', error.message);
            }
        });

        wsExternal.on('close', (code, reason) => {
            const reasonStr = reason ? reason.toString() : 'Sem razão especificada';
            console.warn(`WebSocket externo fechado (código: ${code}): ${reasonStr}`);
            
            // Registrar em arquivo de log para análise posterior
            try {
                if (!fs.existsSync('logs')) {
                    fs.mkdirSync('logs', { recursive: true });
                }
                const logMessage = `[${new Date().toISOString()}] WebSocket fechado - Código: ${code}, Razão: ${reasonStr}, Tentativas: ${reconnectAttempts}/${maxReconnectAttempts}\n`;
                fs.appendFileSync('logs/connection.log', logMessage, { encoding: 'utf8' });
            } catch (logError) {
                console.error('Erro ao registrar log de fechamento:', logError.message);
            }
            
            // Notificar clientes sobre a desconexão
            broadcastToClients({ 
                type: 'connection_status', 
                connected: false,
                timestamp: new Date().toISOString(),
                code: code,
                reason: reasonStr,
                reconnectAttempts: reconnectAttempts,
                maxReconnectAttempts: maxReconnectAttempts
            });
            
            // Limpar intervalos e timeouts
            if (pingInterval) {
                clearInterval(pingInterval);
                pingInterval = null;
            }
            if (pingTimeout) {
                clearTimeout(pingTimeout);
                pingTimeout = null;
            }
            
            // Códigos de fechamento normais (1000, 1001) não devem incrementar o contador de tentativas
            // 1000: Fechamento normal
            // 1001: Indo embora (navegador fechando, etc)
            if (code !== 1000 && code !== 1001) {
                // Incrementar contador de tentativas apenas para fechamentos anormais
                reconnectAttempts++;
            } else {
                console.log('Fechamento normal do WebSocket, reconectando sem penalidade...');
            }
            
            // Marcar que estamos em processo de reconexão
            isReconnecting = true;
            
            // Calcular tempo de espera com backoff exponencial e jitter
            // Usar um delay menor para códigos de fechamento normais
            const baseDelay = (code === 1000 || code === 1001) ? 2000 : 5000; // Reduzido de 3000/10000 para 2000/5000 para reconectar mais rapidamente
            let delay = Math.min(baseDelay * Math.pow(1.3, Math.min(reconnectAttempts - 1, 5)), 60000); // Reduzido de 120000 para 60000 e limitado o crescimento exponencial
            
            // Adicionar jitter (variação aleatória) para evitar reconexões simultâneas
            const jitter = Math.random() * 2000 - 1000; // +/- 1 segundo
            delay = Math.max(1000, delay + jitter); // Garantir pelo menos 1 segundo
            
            console.log(`Tentativa de reconexão ${reconnectAttempts}/${maxReconnectAttempts} em ${Math.round(delay/1000)} segundos`);
            
            // Reconectar após um breve atraso, se não excedeu o número máximo de tentativas
            if (reconnectAttempts <= maxReconnectAttempts) {
                // Limpar qualquer intervalo de reconexão anterior
                if (reconnectInterval) {
                    clearTimeout(reconnectInterval);
                    reconnectInterval = null;
                }
                
                reconnectInterval = setTimeout(() => {
                    console.log('Tentando reconectar após fechamento...');
                    // Tentar fazer login novamente antes de reconectar para códigos de erro específicos
                    if (code === 1006 || code === 1011 || code === 1012) { // Fechamento anormal, erro interno ou reinício
                        login().then(newToken => {
                            token = newToken;
                            console.log('Token atualizado com sucesso após fechamento anormal');
                            connectExternalWS();
                        }).catch(error => {
                            console.error('Erro ao atualizar token após fechamento:', error.message);
                            // Tentar novamente após um breve atraso
                            setTimeout(() => {
                                connectExternalWS();
                            }, 5000);
                        });
                    } else {
                        connectExternalWS();
                    }
                }, delay);
            } else {
                console.log('Número máximo de tentativas de reconexão atingido. Aguardando interação do usuário ou reset automático.');
                broadcastToClients({ 
                    type: 'connection_status', 
                    connected: false, 
                    error: 'Número máximo de tentativas de reconexão atingido. Clique em Reconectar para tentar novamente.',
                    reconnectAttempts: reconnectAttempts,
                    maxReconnectAttempts: maxReconnectAttempts
                });
                
                // Resetar contador após um tempo maior e tentar novamente
                // Isso permite que o sistema se recupere automaticamente após um período
                setTimeout(() => {
                    console.log('Resetando contador de tentativas após período de espera prolongado');
                    reconnectAttempts = Math.floor(maxReconnectAttempts / 2); // Resetar para metade do máximo
                    connectExternalWS();
                }, 600000); // 10 minutos
            }
        });

        wsExternal.on('error', (err) => {
            console.error('Erro no WebSocket externo:', err.message);
            
            // Registrar em arquivo de log para análise posterior
            try {
                if (!fs.existsSync('logs')) {
                    fs.mkdirSync('logs', { recursive: true });
                }
                const logMessage = `[${new Date().toISOString()}] Erro no WebSocket - Mensagem: ${err.message}, Tentativas: ${reconnectAttempts}/${maxReconnectAttempts}\n`;
                fs.appendFileSync('logs/connection.log', logMessage, { encoding: 'utf8' });
            } catch (logError) {
                console.error('Erro ao registrar log de erro:', logError.message);
            }
            
            // Notificar clientes sobre o erro
            broadcastToClients({ 
                type: 'error', 
                error: 'Erro na conexão WebSocket: ' + err.message,
                timestamp: new Date().toISOString(),
                reconnectAttempts: reconnectAttempts,
                maxReconnectAttempts: maxReconnectAttempts
            });
            
            // Marcar que estamos em processo de reconexão
            // Normalmente o evento 'close' será acionado após o erro, mas em alguns casos isso pode não acontecer
            isReconnecting = true;
            
            // Verificar o estado atual do WebSocket
            if (wsExternal) {
                const stateNames = ['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED'];
                console.log(`Estado atual do WebSocket após erro: ${stateNames[wsExternal.readyState]} (${wsExternal.readyState})`);
                
                // Se o WebSocket estiver em um estado que não vai acionar o evento 'close' automaticamente
                // podemos forçar o fechamento para garantir que o processo de reconexão seja iniciado
                if (wsExternal.readyState === WebSocket.OPEN) {
                    console.log('Fechando WebSocket após erro para forçar reconexão...');
                    try {
                        wsExternal.close(1006, 'Fechando após erro para forçar reconexão');
                    } catch (closeError) {
                        console.error('Erro ao tentar fechar WebSocket:', closeError.message);
                    }
                }
            }
            
            // Não precisamos iniciar a reconexão aqui, pois o evento 'close' será acionado e cuidará disso
            // Mas podemos definir um timeout de segurança caso o evento 'close' não seja disparado
            setTimeout(() => {
                if (isReconnecting && (!wsExternal || wsExternal.readyState !== WebSocket.OPEN)) {
                    console.log('Timeout de segurança após erro - iniciando reconexão forçada');
                    handleConnectionFailure('Timeout de segurança após erro');
                }
            }, 5000); // Reduzido de 10 para 5 segundos para responder mais rapidamente a erros não capturados
        });

    } catch (err) {
        console.error('Erro ao conectar WebSocket externo:', err.message);
        
        // Registrar em arquivo de log para análise posterior
        try {
            if (!fs.existsSync('logs')) {
                fs.mkdirSync('logs', { recursive: true });
            }
            const logMessage = `[${new Date().toISOString()}] Erro ao conectar WebSocket - Mensagem: ${err.message}, Tentativas: ${reconnectAttempts}/${maxReconnectAttempts}\n`;
            fs.appendFileSync('logs/connection.log', logMessage, { encoding: 'utf8' });
        } catch (logError) {
            console.error('Erro ao registrar log de erro de conexão:', logError.message);
        }
        
        // Limpar intervalos e timeouts
        if (pingInterval) {
            clearInterval(pingInterval);
            pingInterval = null;
        }
        if (pingTimeout) {
            clearTimeout(pingTimeout);
            pingTimeout = null;
        }
        if (reconnectInterval) {
            clearTimeout(reconnectInterval);
            reconnectInterval = null;
        }
        
        // Incrementar contador de tentativas
        reconnectAttempts++;
        
        // Marcar que estamos em processo de reconexão
        isReconnecting = true;
        
        // Calcular tempo de espera com backoff exponencial e jitter
        let delay = Math.min(8000 * Math.pow(1.5, reconnectAttempts - 1), 60000);
        
        // Adicionar jitter (variação aleatória) para evitar reconexões simultâneas
        const jitter = Math.random() * 2000 - 1000; // +/- 1 segundo
        delay = Math.max(1000, delay + jitter); // Garantir pelo menos 1 segundo
        
        console.log(`Tentativa de reconexão ${reconnectAttempts}/${maxReconnectAttempts} em ${Math.round(delay/1000)} segundos`);
        
        // Notificar clientes sobre o erro de conexão
        broadcastToClients({ 
            type: 'connection_status', 
            connected: false, 
            error: `Erro ao conectar: ${err.message}`,
            timestamp: new Date().toISOString(),
            reconnectAttempts: reconnectAttempts,
            maxReconnectAttempts: maxReconnectAttempts,
            nextAttemptIn: Math.round(delay/1000)
        });
        
        if (reconnectAttempts <= maxReconnectAttempts) {
            reconnectInterval = setTimeout(() => {
                console.log('Tentando reconectar após erro de conexão...');
                // Tentar fazer login novamente antes de reconectar
                login().then(newToken => {
                    if (newToken) {
                        token = newToken;
                        console.log('Token atualizado com sucesso após erro de conexão');
                    }
                    connectExternalWS();
                }).catch(loginError => {
                    console.error('Erro ao atualizar token após erro de conexão:', loginError.message);
                    // Tentar novamente após um breve atraso
                    setTimeout(() => {
                        connectExternalWS();
                    }, 5000);
                });
            }, delay);
        } else {
            console.log('Número máximo de tentativas de reconexão atingido. Aguardando interação do usuário ou reset automático.');
            broadcastToClients({ 
                type: 'connection_status', 
                connected: false, 
                error: 'Número máximo de tentativas de reconexão atingido. Clique em Reconectar para tentar novamente.',
                reconnectAttempts: reconnectAttempts,
                maxReconnectAttempts: maxReconnectAttempts
            });
            
            // Resetar contador após um tempo maior e tentar novamente
            // Isso permite que o sistema se recupere automaticamente após um período
            setTimeout(() => {
                console.log('Resetando contador de tentativas após período de espera prolongado');
                reconnectAttempts = Math.floor(maxReconnectAttempts / 2); // Resetar para metade do máximo
                connectExternalWS();
            }, 600000); // 10 minutos
        }
    }
}

// Função para iniciar o intervalo de ping
function startPingInterval() {
    // Limpar intervalo anterior se existir
    if (pingInterval) {
        clearInterval(pingInterval);
        pingInterval = null;
        console.log('Intervalo de ping anterior limpo');
    }
    
    // Limpar timeout de ping se existir
    if (pingTimeout) {
        clearTimeout(pingTimeout);
        pingTimeout = null;
        console.log('Timeout de ping anterior limpo');
    }
    
    // Enviar mensagem de atividade a cada 30 segundos
    // Reduzido de 120 para 30 segundos para manter a conexão mais ativa
    // e evitar que o servidor feche a conexão por inatividade
    pingInterval = setInterval(() => {
        keepAlive();
    }, 30000);
    console.log('Novo intervalo de ping iniciado: a cada 30 segundos');
    
    // Enviar mensagem inicial após 5 segundos
    // Reduzido de 15 para 5 segundos para estabelecer o padrão de ping/pong mais cedo
    setTimeout(() => {
        console.log('Enviando ping inicial após conexão...');
        keepAlive();
    }, 5000);
}

// Função para manter a conexão ativa
function keepAlive() {
    // Verificar se o WebSocket existe e está em estado OPEN
    if (!wsExternal) {
        console.warn('WebSocket não existe durante keepAlive');
        // Tentar reconectar após um breve atraso se não estiver já em processo de reconexão
        if (!isReconnecting) {
            setTimeout(() => {
                console.log('Tentando reconectar após detectar WebSocket nulo...');
                connectExternalWS();
            }, 5000); // Reduzido de 10 para 5 segundos
        } else {
            console.log('Já existe um processo de reconexão em andamento, aguardando...');
        }
        return;
    }
    
    // Verificar o estado do WebSocket
    if (wsExternal.readyState !== WebSocket.OPEN) {
        const stateNames = ['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED'];
        console.warn(`WebSocket não está aberto durante keepAlive, estado: ${stateNames[wsExternal.readyState]} (${wsExternal.readyState})`);
        
        // Tratar diferentes estados do WebSocket
        if (wsExternal.readyState === WebSocket.CONNECTING) {
            console.log('WebSocket ainda está conectando, aguardando...');
            // Verificar há quanto tempo está tentando conectar
            const connectingTime = Date.now() - (lastPongTime || Date.now());
            if (connectingTime > 30000) { // 30 segundos
                console.warn(`WebSocket está tentando conectar há ${Math.round(connectingTime/1000)}s, forçando reconexão`);
                if (!isReconnecting) {
                    handleConnectionFailure('WebSocket preso no estado CONNECTING por muito tempo');
                }
            }
            return;
        } else if (wsExternal.readyState === WebSocket.CLOSING) {
            console.log('WebSocket está fechando, aguardando evento close...');
            // Não fazer nada, aguardar o evento 'close' que irá disparar a reconexão
            return;
        } else if (wsExternal.readyState === WebSocket.CLOSED) {
            console.log('WebSocket já está fechado, iniciando reconexão...');
            // Iniciar reconexão imediatamente se não estiver já em processo
            if (!isReconnecting) {
                handleConnectionFailure('WebSocket fechado durante verificação de conexão');
            } else {
                console.log('Já existe um processo de reconexão em andamento, aguardando...');
            }
            return;
        }
        return;
    }
    
    try {
        const now = Date.now();
        console.log('Enviando mensagem para manter conexão ativa...');
        
        // Enviar mensagem de keep_alive com timestamp para rastreamento
        wsExternal.send(JSON.stringify({
            type: 'keep_alive',
            timestamp: now,
            reconnectAttempts: reconnectAttempts,
            maxReconnectAttempts: maxReconnectAttempts
        }));
        
        // Também enviar como texto simples para garantir
        // Alguns servidores podem tratar mensagens de texto simples de forma diferente
        setTimeout(() => {
            if (wsExternal && wsExternal.readyState === WebSocket.OPEN) {
                wsExternal.send('ping');
                console.log('Enviado ping como texto simples');
            }
        }, 500);
        
        // Registrar o tempo do último ping enviado
        lastPingTime = now;
        isWaitingForPong = true; // Estamos esperando uma resposta
        
        // Limpar timeout anterior se existir
        if (pingTimeout) {
            clearTimeout(pingTimeout);
            pingTimeout = null;
        }
        
        // Verificar a conexão após um período curto para detectar problemas rapidamente
        // Reduzido de 60 para 15 segundos para identificar problemas mais cedo
        pingTimeout = setTimeout(() => {
            // Se ainda estamos esperando um pong, a conexão pode estar com problemas
            if (isWaitingForPong) {
                console.warn(`Não recebemos resposta ao ping após ${Math.round((Date.now() - lastPingTime)/1000)}s, verificando conexão...`);
                // Não resetar o flag para permitir que checkConnection detecte o problema
                checkConnection();
                
                // Adicionar um segundo timeout para forçar reconexão se não receber resposta
                setTimeout(() => {
                    if (isWaitingForPong && wsExternal && wsExternal.readyState === WebSocket.OPEN) {
                        console.error('Não recebeu resposta após verificação de conexão, forçando reconexão');
                        if (!isReconnecting) {
                            handleConnectionFailure('Timeout de pong após verificação de conexão');
                        }
                    }
                }, 5000); // Reduzido de 10 para 5 segundos para responder mais rapidamente após a verificação de conexão
            }
        }, 15000); // Reduzido para 15 segundos para responder mais rapidamente
    } catch (error) {
        console.error('Erro ao enviar mensagem de keep-alive:', error.message);
        // Não chamar handleConnectionFailure imediatamente, apenas se o erro persistir
        // Isso evita reconexões desnecessárias por erros temporários
        setTimeout(() => {
            if (wsExternal && wsExternal.readyState === WebSocket.OPEN) {
                try {
                    // Tentar enviar uma mensagem simples para testar
                    wsExternal.send(JSON.stringify({ 
                        type: 'ping', 
                        retry: true,
                        timestamp: Date.now() 
                    }));
                    console.log('Conexão recuperada após erro temporário');
                } catch (retryError) {
                    console.error('Erro persistente na conexão, iniciando reconexão:', retryError.message);
                    handleConnectionFailure('Erro persistente após tentativa de recuperação', retryError);
                }
            } else {
                console.warn('WebSocket não está mais aberto após erro, iniciando reconexão...');
                handleConnectionFailure('WebSocket não está mais aberto após erro');
            }
        }, 3000); // Reduzido de 5 para 3 segundos para responder mais rapidamente
    }
}

// Função para verificar se a conexão ainda está ativa
function checkConnection() {
    // Verificar se o WebSocket existe e está aberto
    if (wsExternal && wsExternal.readyState === WebSocket.OPEN) {
        // A conexão ainda está aberta, então está tudo bem
        console.log('Conexão verificada e ainda está aberta');
        
        // Verificar quanto tempo se passou desde o último pong recebido
        const now = Date.now();
        const timeSinceLastPong = lastPongTime ? (now - lastPongTime) : 0;
        const timeSinceLastPing = lastPingTime ? (now - lastPingTime) : 0;
        
        console.log(`Tempo desde último pong: ${Math.round(timeSinceLastPong/1000)}s, último ping: ${Math.round(timeSinceLastPing/1000)}s, isWaitingForPong: ${isWaitingForPong}`);
        
        // Se não recebemos um pong há muito tempo, mas enviamos pings recentemente,
        // a conexão pode estar com problemas mesmo estando aberta
        // Reduzido de 5 minutos (300000) para 1 minuto (60000)
        if (lastPongTime && lastPingTime && timeSinceLastPong > 60000 && timeSinceLastPing < 60000) { // 1 minuto sem pong
            console.warn(`Não recebemos resposta do servidor há ${Math.round(timeSinceLastPong/1000)}s, reconectando...`);
            handleConnectionFailure('Sem resposta do servidor por mais de 1 minuto');
            return;
        }
        
        // Limpar timeout de ping anterior se existir
        if (pingTimeout) {
            clearTimeout(pingTimeout);
            pingTimeout = null;
        }
        
        // Enviar uma mensagem de teste para garantir que a conexão está realmente ativa
        try {
            console.log('Enviando ping para verificar conexão...');
            wsExternal.send(JSON.stringify({
                type: 'connection_check',
                timestamp: now,
                lastPongAgo: Math.round(timeSinceLastPong/1000),
                lastPingAgo: Math.round(timeSinceLastPing/1000)
            }));
            
            // Também enviar como texto simples para garantir
            setTimeout(() => {
                if (wsExternal && wsExternal.readyState === WebSocket.OPEN) {
                    wsExternal.send('ping');
                    console.log('Ping enviado como texto simples');
                }
            }, 500);
            
            // Definir um timeout para verificar se recebemos resposta
            pingTimeout = setTimeout(() => {
                if (isWaitingForPong) {
                    const timeSinceLastPing = Date.now() - lastPingTime;
                    console.warn(`Não recebeu resposta ao ping após ${Math.round(timeSinceLastPing/1000)}s, verificando estado da conexão...`);
                    
                    // Verificar se o WebSocket ainda está aberto
                    if (wsExternal && wsExternal.readyState === WebSocket.OPEN) {
                        console.log('WebSocket ainda está aberto, tentando enviar outro ping...');
                        try {
                            // Enviar ping com informações de diagnóstico
                            wsExternal.send(JSON.stringify({ 
                                type: 'ping', 
                                retry: true, 
                                timestamp: Date.now(),
                                lastPingAgo: Math.round(timeSinceLastPing/1000),
                                lastPongAgo: lastPongTime ? Math.round((Date.now() - lastPongTime)/1000) : null,
                                reconnectAttempts: reconnectAttempts
                            }));
                            
                            // Dar mais tempo para resposta antes de reconectar
            setTimeout(() => {
                if (isWaitingForPong) {
                    console.error('Não recebeu resposta após ping de retry, iniciando reconexão');
                    if (!isReconnecting) {
                        handleConnectionFailure('Timeout de pong após múltiplas tentativas');
                    } else {
                        console.log('Já existe um processo de reconexão em andamento, aguardando...');
                    }
                }
            }, 10000); // Reduzido de 20 para 10 segundos para detectar problemas mais rapidamente
                        } catch (retryError) {
                            console.error('Erro ao enviar ping de retry:', retryError);
                            if (!isReconnecting) {
                                handleConnectionFailure('Erro ao enviar ping de retry', retryError);
                            } else {
                                console.log('Já existe um processo de reconexão em andamento, aguardando...');
                            }
                        }
                    } else {
                        const stateNames = ['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED'];
                        const state = wsExternal ? stateNames[wsExternal.readyState] : 'null';
                        console.warn(`WebSocket não está mais aberto durante espera por pong, estado: ${state}, iniciando reconexão`);
                        if (!isReconnecting) {
                            handleConnectionFailure(`WebSocket não está mais aberto durante espera por pong (estado: ${state})`);
                        } else {
                            console.log('Já existe um processo de reconexão em andamento, aguardando...');
                        }
                    }
                }
            }, 5000); // Reduzido de 10 para 5 segundos para detectar problemas mais rapidamente
            
            // Marcar que estamos esperando por um pong
            isWaitingForPong = true;
            lastPingTime = Date.now();
            
        } catch (error) {
            console.error('Erro ao enviar mensagem de verificação:', error.message);
            // Não chamar handleConnectionFailure imediatamente, dar uma chance para a conexão se recuperar
            setTimeout(() => {
                if (wsExternal && wsExternal.readyState === WebSocket.OPEN) {
                    try {
                        // Tentar enviar novamente
                        wsExternal.send(JSON.stringify({ type: 'ping', retry: true, timestamp: Date.now() }));
                        console.log('Conexão recuperada após erro temporário');
                    } catch (retryError) {
                        console.error('Erro persistente na conexão, iniciando reconexão');
                        handleConnectionFailure('Erro persistente ao tentar enviar ping', retryError);
                    }
                } else {
                    console.warn('WebSocket não está mais aberto após erro, iniciando reconexão');
                    handleConnectionFailure('WebSocket não está mais aberto após erro de ping');
                }
            }, 2000); // Reduzido de 5 para 2 segundos para responder mais rapidamente a erros
        }
    } else if (wsExternal && wsExternal.readyState === WebSocket.CONNECTING) {
        console.log('WebSocket ainda está tentando conectar, aguardando...');
        // Se estiver tentando conectar por muito tempo, forçar reconexão
        const connectingTime = Date.now() - (lastPongTime || Date.now());
        if (connectingTime > 15000) { // Reduzido de 45 para 15 segundos para não esperar tanto tempo
            console.warn(`WebSocket está tentando conectar há ${Math.round(connectingTime/1000)}s, forçando reconexão`);
            if (!isReconnecting) {
                handleConnectionFailure('WebSocket preso no estado CONNECTING por muito tempo');
            } else {
                console.log('Já existe um processo de reconexão em andamento, aguardando...');
            }
        }
    } else if (wsExternal && wsExternal.readyState === WebSocket.CLOSING) {
        console.log('WebSocket está fechando, aguardando finalização...');
        // Aguardar o evento close que deve ocorrer em seguida
        // Se não ocorrer, o próximo checkConnection vai detectar
    } else {
        const stateNames = ['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED'];
        const state = wsExternal ? stateNames[wsExternal.readyState] : 'null';
        console.log(`Conexão não está ativa, estado: ${state}`);
        
        if (!isReconnecting) {
            // Se o WebSocket for nulo ou estiver fechado, iniciar uma nova conexão
            if (!wsExternal || wsExternal.readyState === WebSocket.CLOSED) {
                console.log('WebSocket está fechado ou nulo, iniciando nova conexão...');
                connectExternalWS();
            } else {
                handleConnectionFailure(`Conexão não está ativa durante verificação (estado: ${state})`);
            }
        } else {
            console.log('Já existe um processo de reconexão em andamento, aguardando...');
        }
    }
}

// Função para tratar resposta de pong
function handlePong(data = null) {
    const now = Date.now();
    const timeSinceLastPong = lastPongTime ? (now - lastPongTime) : 0;
    const timeSinceLastPing = lastPingTime ? (now - lastPingTime) : 0;
    
    // Registrar informações detalhadas sobre o pong recebido
    console.log(`Pong recebido do servidor externo. Tempo desde último pong: ${Math.round(timeSinceLastPong/1000)}s, último ping: ${Math.round(timeSinceLastPing/1000)}s`);
    
    if (data && typeof data === 'object') {
        console.log('Dados recebidos com o pong:', JSON.stringify(data));
    }
    
    // Atualizar timestamp do último pong
    lastPongTime = now;
    isWaitingForPong = false;
    
    // Se estávamos em processo de reconexão, marcar como concluído
    if (isReconnecting) {
        console.log('Conexão restabelecida após processo de reconexão');
        isReconnecting = false;
    }
    
    // Resetar contador de tentativas se estiver acima de um certo limite
    // Isso ajuda a recuperar o sistema após uma série de reconexões bem-sucedidas
    if (reconnectAttempts > 0) {
        const oldAttempts = reconnectAttempts;
        if (reconnectAttempts > 5) {
            reconnectAttempts = 3; // Reduzir mais agressivamente para recuperar mais rápido
        } else if (reconnectAttempts > 0) {
            reconnectAttempts = Math.max(0, reconnectAttempts - 2); // Reduzir mais rapidamente
        }
        console.log(`Ajustando contador de tentativas de reconexão de ${oldAttempts} para ${reconnectAttempts} após pong bem-sucedido`);
    }
    
    // Notificar clientes que a conexão está estável
    // Sempre notificar para garantir que os clientes estejam atualizados
    broadcastToClients({ 
        type: 'connection_status', 
        connected: true,
        timestamp: new Date().toISOString(),
        message: reconnectAttempts > 0 ? 'Conexão estável restaurada' : 'Conexão estável',
        reconnectAttempts: reconnectAttempts
    });
    
    // Registrar no log apenas se tivemos problemas recentemente
    if (reconnectAttempts > 0) {
        console.log('Notificação de conexão estável enviada aos clientes');
        
        // Registrar em arquivo de log para análise posterior
        try {
            const logMessage = `[${new Date().toISOString()}] Conexão estável restaurada após ${reconnectAttempts} tentativas de reconexão\n`;
            fs.appendFileSync('logs/connection.log', logMessage, { encoding: 'utf8' });
        } catch (logError) {
            console.error('Erro ao registrar log de conexão restaurada:', logError.message);
        }
    }
    
    // Limpar timeout de ping se existir
    if (pingTimeout) {
        clearTimeout(pingTimeout);
        pingTimeout = null;
        console.log('Timeout de ping limpo após receber pong');
    }
    
    // Reiniciar o intervalo de ping se necessário
    // Isso ajuda a manter a conexão sincronizada
    if (!pingInterval) {
        console.log('Reiniciando intervalo de ping após pong');
        startPingInterval();
    }
}

// Função para lidar com falha de conexão
function handleConnectionFailure(reason = 'Desconhecido', error = null) {
    // Evitar múltiplas chamadas simultâneas
    if (isReconnecting) {
        console.log('Já existe uma reconexão em andamento, ignorando nova solicitação');
        return;
    }
    
    isReconnecting = true;
    
    // Registrar informações detalhadas sobre a desconexão
    const timestamp = new Date().toISOString();
    const now = Date.now();
    const disconnectInfo = {
        timestamp,
        reason,
        reconnectAttempt: reconnectAttempts + 1,
        wsState: wsExternal ? ['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED'][wsExternal.readyState] : 'NULL',
        lastPongAgo: lastPongTime ? Math.round((now - lastPongTime) / 1000) + 's' : 'nunca',
        lastPingAgo: lastPingTime ? Math.round((now - lastPingTime) / 1000) + 's' : 'nunca',
        isWaitingForPong: isWaitingForPong,
        error: error ? (error.message || String(error)) : null
    };
    
    // Log detalhado para diagnóstico
    console.error('=== FALHA DE CONEXÃO WEBSOCKET ===');
    console.error(JSON.stringify(disconnectInfo, null, 2));
    console.error('===================================');
    
    // Registrar em arquivo de log
    try {
        fs.appendFile('logs/connection_failures.log', 
            `\n[${timestamp}] DESCONEXÃO: ${reason}\n` +
            `Estado WS: ${disconnectInfo.wsState}, Última atividade: ${disconnectInfo.lastPongAgo}, Último ping: ${disconnectInfo.lastPingAgo}\n` +
            `Tentativa: ${disconnectInfo.reconnectAttempt}/${maxReconnectAttempts}\n` +
            `${error ? 'Erro: ' + (error.stack || error.message || String(error)) + '\n' : ''}` +
            `-------------------------------------------`, 
            err => {
                if (err) {
                    console.error('Erro ao registrar falha em arquivo:', err);
                    // Tentar criar o diretório se não existir
                    try {
                        fs.mkdirSync('logs', { recursive: true });
                        // Tentar novamente após criar o diretório
                        fs.appendFile('logs/connection_failures.log', 
                            `\n[${timestamp}] DESCONEXÃO: ${reason} (retry)\n`, 
                            err2 => {
                                if (err2) console.error('Falha persistente ao registrar em log:', err2);
                            }
                        );
                    } catch (mkdirErr) {
                        console.error('Erro ao criar diretório de logs:', mkdirErr);
                    }
                }
            }
        );
    } catch (fsError) {
        console.error('Erro crítico ao tentar registrar log:', fsError);
    }
    
    // Limpar intervalos e timeouts
    if (pingInterval) {
        clearInterval(pingInterval);
        pingInterval = null;
        console.log('Intervalo de ping limpo');
    }
    
    if (pingTimeout) {
        clearTimeout(pingTimeout);
        pingTimeout = null;
        console.log('Timeout de ping limpo');
    }
    
    if (reconnectInterval) {
        clearTimeout(reconnectInterval);
        reconnectInterval = null;
        console.log('Intervalo de reconexão anterior limpo');
    }
    
    // Fechar conexão existente se estiver em estado diferente de CLOSED
    if (wsExternal && wsExternal.readyState !== WebSocket.CLOSED) {
        try {
            console.log(`Fechando WebSocket existente (estado: ${['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED'][wsExternal.readyState]})`);
            wsExternal.close(1000, reason);
        } catch (error) {
            console.error('Erro ao fechar WebSocket:', error);
        }
    }
    
    // Notificar clientes sobre a desconexão
    broadcastToClients({ 
        type: 'connection_status', 
        connected: false,
        reason: reason,
        timestamp: timestamp,
        reconnectAttempt: reconnectAttempts + 1,
        maxAttempts: maxReconnectAttempts
    });
    
    // Incrementar contador de tentativas
    reconnectAttempts++;
    
    // Calcular tempo de espera com backoff exponencial mais agressivo
    // Base menor (5s) e crescimento mais rápido para tentar reconectar mais rapidamente
    const baseDelay = 5000; // 5 segundos
    const maxDelay = 60000; // 1 minuto
    
    // Usar um fator de crescimento mais agressivo (1.5) e adicionar um jitter aleatório menor
    // para evitar que múltiplos clientes tentem reconectar exatamente ao mesmo tempo
    const jitter = Math.random() * 1000 - 500; // +/- 0.5 segundos
    const calculatedDelay = baseDelay * Math.pow(1.5, Math.min(reconnectAttempts - 1, 5)); // Limitar o crescimento exponencial
    const delay = Math.min(calculatedDelay + jitter, maxDelay);
    
    console.log(`Tentativa de reconexão ${reconnectAttempts}/${maxReconnectAttempts} em ${Math.round(delay/1000)} segundos`);
    
    // Reconectar após um breve atraso, se não excedeu o número máximo de tentativas
    if (reconnectAttempts <= maxReconnectAttempts) {
        reconnectInterval = setTimeout(() => {
            console.log('Iniciando processo de reconexão...');
            isReconnecting = false; // Resetar flag para permitir novas tentativas se esta falhar
            
            // Tentar fazer login novamente antes de reconectar
            login().then(newToken => {
                token = newToken;
                console.log('Token atualizado com sucesso, tentando reconectar...');
                connectExternalWS();
            }).catch(error => {
                console.error('Erro ao atualizar token:', error.message);
                // Mesmo com erro no token, tentar reconectar
                connectExternalWS();
            });
        }, delay);
    } else {
        console.warn('Número máximo de tentativas de reconexão atingido. Continuando tentativas com intervalo maior...');
        // Em vez de parar completamente, continuar tentando com um intervalo maior
        reconnectInterval = setTimeout(() => {
            // Resetar o contador para permitir mais tentativas
            reconnectAttempts = Math.floor(maxReconnectAttempts / 2); // Resetar para metade do máximo
            console.log(`Resetando contador de tentativas para ${reconnectAttempts}`);
            isReconnecting = false; // Resetar flag para permitir novas tentativas
            
            // Tentar fazer login novamente antes de reconectar
            login().then(newToken => {
                token = newToken;
                console.log('Token atualizado com sucesso após limite de tentativas');
                connectExternalWS();
            }).catch(error => {
                console.error('Erro ao atualizar token após limite de tentativas:', error.message);
                connectExternalWS();
            });
        }, 60000); // Reduzido de 10 minutos para 1 minuto
        
        broadcastToClients({ 
            type: 'connection_status', 
            connected: false, 
            error: 'Número máximo de tentativas de reconexão atingido. Tentando novamente em 1 minuto...'
        });
    }
}

// Função para verificar inatividade e reconectar se necessário
let inactivityCheckInterval;
function startInactivityCheck() {
    // Limpar intervalo anterior se existir
    if (inactivityCheckInterval) {
        clearInterval(inactivityCheckInterval);
        inactivityCheckInterval = null;
        console.log('Intervalo de verificação de inatividade anterior limpo');
    }
    
    // Verificar a cada 2 minutos se houve atividade recente (reduzido de 5 para 2 minutos)
    inactivityCheckInterval = setInterval(() => {
        console.log('Executando verificação de inatividade...');
        if (!lastPongTime) {
            console.warn('Nenhuma atividade registrada desde o início do servidor');
            return; // Aguardar primeira conexão
        }
        
        const now = Date.now();
        const timeSinceLastActivity = now - lastPongTime;
        const timeSinceLastPing = lastPingTime ? (now - lastPingTime) : 0;
        
        console.log(`Verificação de inatividade: ${Math.round(timeSinceLastActivity/60000)} minutos desde último pong, ${Math.round(timeSinceLastPing/60000)} minutos desde último ping`);
        
        // Se não houver atividade por mais de 3 minutos (reduzido de 15 para 3 minutos), forçar reconexão
        if (timeSinceLastActivity > 3 * 60 * 1000) {
            console.warn(`Inatividade detectada por mais de 3 minutos (${Math.round(timeSinceLastActivity/60000)} minutos), forçando reconexão...`);
            
            // Verificar estado atual do WebSocket
            if (wsExternal) {
                const state = wsExternal.readyState;
                const stateNames = ['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED'];
                console.log(`Estado atual do WebSocket: ${stateNames[state]} (${state})`);
                
                // Tentar enviar um ping antes de decidir reconectar
                if (state === WebSocket.OPEN) {
                    console.log('WebSocket está aberto mas inativo, tentando enviar ping de verificação...');
                    
                    try {
                        // Enviar ping e aguardar resposta por um curto período
                        wsExternal.send(JSON.stringify({
                            type: 'ping',
                            timestamp: now,
                            inactivity_check: true
                        }));
                        
                        // Definir um timeout curto para verificar resposta
                        setTimeout(() => {
                            // Se ainda não recebemos resposta após o ping de verificação
                            if (lastPongTime < now) {
                                console.warn('Não recebeu resposta ao ping de verificação de inatividade, forçando reconexão');
                                handleConnectionFailure('WebSocket inativo por mais de 3 minutos, sem resposta ao ping de verificação');
                            } else {
                                console.log('Recebeu resposta ao ping de verificação, conexão restaurada');
                            }
                        }, 2000); // Reduzido de 5 para 2 segundos para responder mais rapidamente
                        
                    } catch (error) {
                        console.error('Erro ao enviar ping de verificação:', error);
                        handleConnectionFailure('Erro ao enviar ping de verificação de inatividade', error);
                    }
                    
                } else if (state === WebSocket.CONNECTING) {
                    console.log('WebSocket está tentando conectar há muito tempo, abortando...');
                    try {
                        wsExternal.terminate(); // Forçar fechamento
                    } catch (error) {
                        console.error('Erro ao terminar WebSocket:', error);
                    }
                    handleConnectionFailure('WebSocket preso no estado CONNECTING por muito tempo');
                } else if (state === WebSocket.CLOSED || state === WebSocket.CLOSING) {
                    console.log('WebSocket já está fechado ou fechando, iniciando nova conexão');
                    // Apenas iniciar nova conexão se não estiver em processo de reconexão
                    if (!isReconnecting) {
                        connectExternalWS();
                    } else {
                        console.log('Já existe um processo de reconexão em andamento, aguardando...');
                    }
                }
            } else {
                console.log('WebSocket não existe, iniciando nova conexão');
                // Apenas iniciar nova conexão se não estiver em processo de reconexão
                if (!isReconnecting) {
                    connectExternalWS();
                } else {
                    console.log('Já existe um processo de reconexão em andamento, aguardando...');
                }
            }
            
            // Atualizar timestamp para evitar múltiplas reconexões
            lastPongTime = now;
        }
    }, 120000); // Verificar a cada 2 minutos (reduzido de 5 minutos)
}

// Inicializar servidor
server.listen(8081, () => {
    console.log('=================================');
    console.log('🚀 Servidor WhatsApp Clone rodando!');
    console.log('📱 Acesse: http://localhost:8081');
    console.log('📞 Telefone:', PHONE_NUMBER);
    console.log('🔗 API Send:', SEND_URL);
    console.log('=================================');
    
    // Conectar ao WebSocket externo
    connectExternalWS();
    
    // Iniciar verificação de inatividade
    startInactivityCheck();
});

// Lidar com encerramento gracioso
process.on('SIGINT', () => {
    console.log('\n🛑 Encerrando servidor...');
    if (wsExternal) {
        wsExternal.close();
    }
    server.close(() => {
        console.log('✅ Servidor encerrado');
        process.exit(0);
    });
});

// Tratamento de erros não capturados para evitar que o processo termine
process.on('uncaughtException', (error) => {
    console.error('Erro não capturado:', error);
    // Registrar o erro, mas não encerrar o processo
    // Isso permite que o serviço continue funcionando mesmo após erros inesperados
    
    // Se o erro estiver relacionado ao WebSocket, tentar reconectar
    if (error.message && (error.message.includes('WebSocket') || error.message.includes('network') || error.message.includes('connection'))) {
        console.log('Erro relacionado à conexão detectado, tentando reconectar...');
        // Esperar um pouco antes de tentar reconectar
        setTimeout(() => {
            try {
                if (wsExternal && wsExternal.readyState !== WebSocket.CLOSED) {
                    try {
                        wsExternal.close();
                    } catch (closeError) {
                        console.error('Erro ao fechar WebSocket após erro:', closeError);
                    }
                }
                connectExternalWS();
            } catch (reconnectError) {
                console.error('Erro ao tentar reconectar após erro não capturado:', reconnectError);
            }
        }, 5000); // Reduzido de 10 para 5 segundos para responder mais rapidamente a erros não capturados
    }
});

// Tratamento de rejeições de promessas não tratadas
process.on('unhandledRejection', (reason, promise) => {
    console.error('Promise rejeitada não tratada:', reason);
    // Registrar o erro, mas não encerrar o processo
    // Isso permite que o serviço continue funcionando mesmo após erros inesperados
});

// Tratamento para quando o processo recebe um sinal para terminar
process.on('SIGTERM', () => {
    console.log('Recebido sinal SIGTERM, encerrando graciosamente...');
    if (wsExternal) {
        try {
            wsExternal.close();
        } catch (error) {
            console.error('Erro ao fechar WebSocket durante SIGTERM:', error);
        }
    }
    server.close(() => {
        console.log('Servidor HTTP encerrado, terminando processo');
        process.exit(0);
    });
    
    // Forçar encerramento após 5 segundos se o servidor não fechar normalmente
    setTimeout(() => {
        console.log('Forçando encerramento após timeout');
        process.exit(1);
    }, 5000);
});