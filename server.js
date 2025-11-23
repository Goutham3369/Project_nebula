const express = require('express');
const next = require('next');
const http = require('http');
const { Server } = require('socket.io');
const axios = require('axios');
const url = require('url');

const dev = process.env.NODE_ENV !== 'production';
const app = next({ dev });
const handle = app.getRequestHandler();

app.prepare().then(() => {
    const server = express();
    const httpServer = http.createServer(server);
    const io = new Server(httpServer);

    // Socket.io logic
    io.on('connection', (socket) => {
        console.log('Client connected:', socket.id);

        socket.on('spawn-window', (data) => {
            socket.broadcast.emit('spawn-window', data);
        });

        socket.on('update-window', (data) => {
            socket.broadcast.emit('update-window', data);
        });
    });

    // Proxy Middleware
    server.get('/proxy', async (req, res) => {
        const targetUrl = req.query.url;
        if (!targetUrl) return res.status(400).send('URL required');

        try {
            const response = await axios.get(targetUrl, {
                responseType: 'text',
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
                }
            });

            let html = response.data;
            const baseUrl = new URL(targetUrl);

            // Basic rewriting of relative links to absolute
            // This is a naive regex approach, a real browser engine does this better but this works for MVP
            html = html.replace(/(href|src)="([^"]*)"/g, (match, attr, link) => {
                if (link.startsWith('http') || link.startsWith('//') || link.startsWith('data:')) {
                    return match;
                }
                try {
                    const absoluteUrl = new URL(link, baseUrl).href;
                    return `${attr}="${absoluteUrl}"`;
                } catch (e) {
                    return match;
                }
            });

            // Inject a script to intercept clicks and navigation? 
            // For now, let's just let them navigate. If they navigate, it might break the proxy if they go to a relative link 
            // that the browser tries to fetch from localhost.
            // Ideally we rewrite all links to go through /proxy?url=...
            // Let's try to rewrite <a> tags to point back to our proxy.
            html = html.replace(/<a[^>]+href="([^"]*)"[^>]*>/g, (match, link) => {
                if (!link) return match;
                try {
                    const absoluteUrl = new URL(link, baseUrl).href;
                    const proxyUrl = `/proxy?url=${encodeURIComponent(absoluteUrl)}`;
                    return match.replace(link, proxyUrl);
                } catch (e) {
                    return match;
                }
            });

            // Remove security headers that block iframing
            res.removeHeader('X-Frame-Options');
            res.removeHeader('Content-Security-Policy');
            res.setHeader('Access-Control-Allow-Origin', '*');

            res.send(html);
        } catch (err) {
            console.error('Proxy error:', err.message);
            res.status(500).send(`Error fetching URL: ${err.message}`);
        }
    });

    server.all('*', (req, res) => {
        return handle(req, res);
    });

    const PORT = process.env.PORT || 3000;
    httpServer.listen(PORT, (err) => {
        if (err) throw err;
        console.log(`> Ready on http://localhost:${PORT}`);
    });
});
