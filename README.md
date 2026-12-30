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
- `public/_headers` fornece um exemplo de cabeçalhos para hospedagem que suporte o formato `_headers`. Ajuste `connect-src`, `font-src` e `style-src` se mudar recursos/estilos. A política CSP não usa `unsafe-eval`; o `unsafe-inline` de estilos é necessário ao runtime do Vite e pode ser removido na política de produção após confirmar os estilos gerados.
- O Service Worker armazena apenas respostas GET da própria origem e remove caches de versões anteriores.
- No futuro, se for adicionado backend/login: usar HTTPS, cookies `HttpOnly; Secure; SameSite` ou autenticação gerenciada; nunca incluir segredos/chaves no bundle do navegador.

## GitHub

O workflow `.github/workflows/ci.yml` executa lint, tipos, testes e build em pushes e pull requests. Para publicar, configure um remote `origin` e execute:

```bash
git add .
git diff --cached --name-only
git commit -m "feat: create Vôlei de Sexta PWA"
git push -u origin HEAD
```

Não há URL de repositório configurada neste workspace e o GitHub CLI não está disponível. Depois de criar o repositório vazio no GitHub, use o endereço fornecido por ele:

```bash
git remote add origin <URL_DO_REPOSITORIO>
git push -u origin HEAD
```

Não substitua o marcador por uma URL presumida.
