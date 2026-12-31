# Vôlei de Sexta

PWA mobile-first para organizar jogadores, sortear times e marcar partidas. A aplicação funciona localmente e não envia dados pessoais para servidores.

## Executar no VS Code

Requisitos: Node.js `^20.19.0` ou `>=22.12.0` e npm `>=10`.

```bash
npm install
npm run dev
```

Abra o endereço local exibido pelo Vite. Os dados ficam no `LocalStorage` deste navegador; o backup pode ser exportado em JSON e importado em outro dispositivo.

## Validação

```bash
npm run lint
npm run typecheck
npm test
npm run build
npm audit --audit-level=high
```

Antes de publicar, revise arquivos staged e procure possíveis segredos:

```bash
git diff --cached --name-only
git grep -n -I -E "(gh[pousr]_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----)" -- .
```

## Privacidade e segurança

- Não há conta, telemetria, coleta de localização nem envio de dados dos jogadores.
- A persistência valida versão, estrutura e checksum FNV-1a para detectar corrupção acidental. Esse checksum **não é criptográfico** e não autentica nem protege dados contra adulteração intencional.
- A importação de backup valida o mesmo schema e checksum antes de alterar o estado.
- Nomes são normalizados e renderizados como texto React; conteúdo nunca é interpretado como HTML.
- `public/_headers` fornece cabeçalhos para hospedagens que suportem o formato `_headers`. A CSP de produção permite somente estilos, imagens, fontes e workers da própria origem; não usa `unsafe-eval` nem `unsafe-inline`. A meta CSP do HTML permite estilos inline apenas para o HMR do Vite durante desenvolvimento; as políticas se combinam no navegador e o cabeçalho de produção continua restringindo estilos inline.
- O Service Worker armazena apenas respostas GET da própria origem e remove caches de versões anteriores.
- No futuro, se for adicionado backend/login: usar HTTPS, cookies `HttpOnly; Secure; SameSite` ou autenticação gerenciada; nunca incluir segredos/chaves no bundle do navegador.

## GitHub

O workflow `.github/workflows/ci.yml` executa lint, tipos, testes e build em pushes e pull requests.

Para publicar no GitHub Pages, configure **Settings > Pages > Build and deployment > Source** como **GitHub Actions**. O workflow `.github/workflows/deploy-pages.yml` compila e publica `dist` a cada push na branch `main`. O site fica em:

https://leooszz29.github.io/aplicativo_volei_sexta/

O remote `origin` deste projeto aponta para o repositório GitHub; para publicar commits futuros:

```bash
git push origin main
```
