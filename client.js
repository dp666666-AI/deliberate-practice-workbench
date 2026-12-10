window.__ModuleLoader__.load({
  id: '@local/agent-workbench',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useRef, useEffect, useMemo, useCallback, memo } = React

    const API = '/aw'

    /* ================================================================ 头像 */

    const MARKS = {
      orb: (at, bg) => [
        h('circle', { cx: 32, cy: 32, r: 13, fill: 'none', stroke: '#fff', strokeWidth: 4, opacity: 0.92 }),
        h('circle', { cx: 32, cy: 32, r: 4, fill: '#fff' }),
      ],
      bars: () => [
        h('rect', { x: 20, y: 34, width: 6, height: 12, rx: 3, fill: '#fff', opacity: 0.8 }),
        h('rect', { x: 29, y: 25, width: 6, height: 21, rx: 3, fill: '#fff', opacity: 0.96 }),
        h('rect', { x: 38, y: 30, width: 6, height: 16, rx: 3, fill: '#fff', opacity: 0.72 }),
      ],
      wave: () => [
        h('path', {
          d: 'M17 36c5-11 9.5-11 14.5 0s9.5 11 14.5 0',
          fill: 'none',
          stroke: '#fff',
          strokeWidth: 4,
          strokeLinecap: 'round',
        }),
      ],
      diamond: (at, bg) => [
        h('rect', { x: 25, y: 25, width: 15, height: 15, rx: 3, fill: '#fff', opacity: 0.92, transform: 'rotate(45 32 32)' }),
        h('circle', { cx: 32, cy: 32, r: 2.6, fill: bg }),
      ],
      arc: () => [
        h('path', { d: 'M20 39a12 12 0 0 1 24 0', fill: 'none', stroke: '#fff', strokeWidth: 4, strokeLinecap: 'round' }),
        h('circle', { cx: 32, cy: 23, r: 3.4, fill: '#fff' }),
      ],
      star: () => [
        h('path', {
          d: 'M32 18l3.5 8.3 8.3 3.5-8.3 3.5-3.5 8.3-3.5-8.3-8.3-3.5 8.3-3.5z',
          fill: '#fff',
          opacity: 0.95,
        }),
      ],
    }

    const AVATARS = [
      { bg: '#3D63E9', mark: 'orb' },
      { bg: '#2E8F63', mark: 'wave' },
      { bg: '#C06B2E', mark: 'bars' },
      { bg: '#6C4BC9', mark: 'diamond' },
      { bg: '#B8405F', mark: 'arc' },
      { bg: '#2A7E96', mark: 'star' },
      { bg: '#3B45A8', mark: 'bars' },
      { bg: '#177F6B', mark: 'star' },
      { bg: '#A85B22', mark: 'orb' },
      { bg: '#8A3F86', mark: 'wave' },
      { bg: '#A03A3A', mark: 'diamond' },
      { bg: '#2C6E8F', mark: 'arc' },
    ]

    const hashOf = (text) => {
      let value = 0
      for (let index = 0; index < text.length; index += 1) value = (value * 31 + text.charCodeAt(index)) % 100000
      return value
    }

    const avatarIndex = (agent) => {
      if (agent && typeof agent.avatar === 'string') {
        const match = /^preset:(\d{1,2})$/.exec(agent.avatar)
        if (match) return Number(match[1]) % AVATARS.length
      }
      return hashOf(String((agent && agent.name) || '?')) % AVATARS.length
    }

    const uploaded = (agent) => agent && typeof agent.avatar === 'string' && agent.avatar.startsWith('data:image/')

    function Avatar(props) {
      const size = props.size || 32
      const agent = props.agent || {}
      if (uploaded(agent)) {
        return h('img', {
          src: agent.avatar,
          width: size,
          height: size,
          alt: '',
          style: { width: size, height: size, borderRadius: '50%', objectFit: 'cover', display: 'block', flex: '0 0 auto' },
        })
      }
      const preset = AVATARS[avatarIndex(agent)]
      const draw = MARKS[preset.mark] || MARKS.orb
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 64 64',
          'aria-hidden': true,
          style: { display: 'block', flex: '0 0 auto' },
        },
        h('circle', { cx: 32, cy: 32, r: 32, fill: preset.bg }),
        draw(h, preset.bg),
      )
    }

    /* ============================================================== Markdown */

    const INLINE = /(`[^`\n]+`)|(\*\*[^*\n]+\*\*)|(\*[^*\n]+\*)|(\[[^\]\n]+\]\((?:https?:\/\/|mailto:)[^)\s]+\))/g

    function inlineNodes(text, keyBase) {
      const nodes = []
      let last = 0
      let key = 0
      INLINE.lastIndex = 0
      let match = INLINE.exec(text)
      while (match) {
        if (match.index > last) nodes.push(text.slice(last, match.index))
        const token = match[0]
        if (token.charAt(0) === '`') {
          nodes.push(h('code', { key: keyBase + '-' + key++ }, token.slice(1, -1)))
        } else if (token.startsWith('**')) {
          nodes.push(h('strong', { key: keyBase + '-' + key++ }, token.slice(2, -2)))
        } else if (token.charAt(0) === '*') {
          nodes.push(h('em', { key: keyBase + '-' + key++ }, token.slice(1, -1)))
        } else {
          const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token)
          nodes.push(
            h(
              'a',
              { key: keyBase + '-' + key++, href: link[2], target: '_blank', rel: 'noreferrer noopener' },
              link[1],
            ),
          )
        }
        last = match.index + token.length
        match = INLINE.exec(text)
      }
      if (last < text.length) nodes.push(text.slice(last))
      return nodes
    }

    function paragraphNodes(lines, keyBase) {
      const nodes = []
      lines.forEach((line, index) => {
        if (index > 0) nodes.push(h('br', { key: keyBase + '-br-' + index }))
        inlineNodes(line, keyBase + '-' + index).forEach((node, inner) => {
          nodes.push(typeof node === 'string' ? node : React.cloneElement(node, { key: keyBase + '-' + index + '-' + inner }))
        })
      })
      return nodes
    }

    function CodeBlock(props) {
      const [copied, setCopied] = useState(false)
      const copy = () => {
        try {
          navigator.clipboard.writeText(props.code)
          setCopied(true)
          setTimeout(() => setCopied(false), 1400)
        } catch {
          /* 剪贴板不可用就算了 */
        }
      }
      return h(
        'div',
        { className: 'aw-code' },
        h(
          'div',
          { className: 'aw-code-head' },
          h('span', null, props.lang || 'code'),
          h('button', { type: 'button', className: 'aw-code-copy', onClick: copy }, copied ? '已复制' : '复制'),
        ),
        h('pre', null, h('code', null, props.code)),
      )
    }

    function parseBlocks(text) {
      const lines = String(text || '').replace(/\r\n/g, '\n').split('\n')
      const out = []
      let index = 0
      let key = 0
      const isList = (line) => /^\s*([-*+])\s+/.test(line)
      const isOrdered = (line) => /^\s*\d+[.)]\s+/.test(line)
      const isQuote = (line) => /^>\s?/.test(line)

      while (index < lines.length) {
        const line = lines[index]
        const trimmed = line.trim()

        if (trimmed.startsWith('```')) {
          const lang = trimmed.slice(3).trim()
          const body = []
          index += 1
          while (index < lines.length && !lines[index].trim().startsWith('```')) {
            body.push(lines[index])
            index += 1
          }
          index += 1
          out.push(h(CodeBlock, { key: 'c' + key++, code: body.join('\n'), lang }))
          continue
        }

        if (trimmed === '') {
          index += 1
          continue
        }

        const heading = /^(#{1,4})\s+(.*)$/.exec(line)
        if (heading) {
          const level = Math.min(heading[1].length + 2, 5)
          out.push(h('h' + level, { key: 'h' + key++ }, inlineNodes(heading[2], 'h' + key)))
          index += 1
          continue
        }

        if (isQuote(line)) {
          const body = []
          while (index < lines.length && isQuote(lines[index])) {
            body.push(lines[index].replace(/^>\s?/, ''))
            index += 1
          }
          out.push(h('blockquote', { key: 'q' + key++ }, paragraphNodes(body, 'q' + key)))
          continue
        }

        if (isList(line)) {
          const items = []
          while (index < lines.length && isList(lines[index])) {
            items.push(h('li', { key: 'li' + key + '-' + items.length }, inlineNodes(lines[index].replace(/^\s*([-*+])\s+/, ''), 'li' + key + '-' + items.length)))
            index += 1
          }
          out.push(h('ul', { key: 'u' + key++ }, items))
          continue
        }

        if (isOrdered(line)) {
          const items = []
          while (index < lines.length && isOrdered(lines[index])) {
            items.push(h('li', { key: 'oi' + key + '-' + items.length }, inlineNodes(lines[index].replace(/^\s*\d+[.)]\s+/, ''), 'oi' + key + '-' + items.length)))
            index += 1
          }
          out.push(h('ol', { key: 'o' + key++ }, items))
          continue
        }

        if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
          out.push(h('hr', { key: 'r' + key++ }))
          index += 1
          continue
        }

        if (/^\s*\|.*\|\s*$/.test(line) && index + 1 < lines.length && /^\s*\|[\s:|-]+\|\s*$/.test(lines[index + 1])) {
          const cellsOf = (row) =>
            row
              .trim()
              .replace(/^\|/, '')
              .replace(/\|$/, '')
              .split('|')
              .map((cell) => cell.trim())
          const header = cellsOf(line)
          const body = []
          index += 2
          while (index < lines.length && /^\s*\|.*\|\s*$/.test(lines[index])) {
            body.push(cellsOf(lines[index]))
            index += 1
          }
          out.push(
            h(
              'table',
              { key: 't' + key++ },
              h(
                'thead',
                null,
                h(
                  'tr',
                  null,
                  header.map((cell, cellIndex) => h('th', { key: 'th' + cellIndex }, inlineNodes(cell, 'th' + cellIndex))),
                ),
              ),
              h(
                'tbody',
                null,
                body.map((row, rowIndex) =>
                  h(
                    'tr',
                    { key: 'tr' + rowIndex },
                    row.map((cell, cellIndex) =>
                      h('td', { key: 'td' + cellIndex }, inlineNodes(cell, 'td' + rowIndex + cellIndex)),
                    ),
                  ),
                ),
              ),
            ),
          )
          continue
        }

        const body = []
        while (index < lines.length) {
          const current = lines[index]
          if (
            current.trim() === '' ||
            current.trim().startsWith('```') ||
            /^#{1,4}\s+/.test(current) ||
            isList(current) ||
            isOrdered(current) ||
            isQuote(current)
          ) {
            break
          }
          body.push(current)
          index += 1
        }
        if (body.length > 0) out.push(h('p', { key: 'p' + key++ }, paragraphNodes(body, 'p' + key)))
      }
      return out
    }

    function Markdown(props) {
      const blocks = useMemo(() => parseBlocks(props.text), [props.text])
      return h('div', { className: 'aw-md' }, blocks)
    }

    /* ================================================================ 图标 */

    function Icon(props) {
      const size = props.size || 16
      const common = {
        viewBox: '0 0 24 24',
        width: size,
        height: size,
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.9,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': true,
        style: { display: 'block' },
      }
      if (props.name === 'plus') return h('svg', common, h('path', { d: 'M12 5v14M5 12h14' }))
      if (props.name === 'send') return h('svg', common, h('path', { d: 'M12 19V6M6 12l6-6 6 6' }))
      if (props.name === 'stop') return h('svg', common, h('rect', { x: 7, y: 7, width: 10, height: 10, rx: 2, fill: 'currentColor', stroke: 'none' }))
      if (props.name === 'gear')
        return h(
          'svg',
          common,
          h('path', { d: 'M4 7h10M18 7h2M4 12h4M12 12h8M4 17h10M18 17h2' }),
          h('circle', { cx: 16, cy: 7, r: 2 }),
          h('circle', { cx: 10, cy: 12, r: 2 }),
          h('circle', { cx: 16, cy: 17, r: 2 }),
        )
      if (props.name === 'pencil')
        return h('svg', common, h('path', { d: 'M4 20h4l10-10-4-4L4 16z' }), h('path', { d: 'M13.5 6.5l4 4' }))
      if (props.name === 'clear')
        return h('svg', common, h('path', { d: 'M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13' }), h('path', { d: 'M10 11v6M14 11v6' }))
      if (props.name === 'back') return h('svg', common, h('path', { d: 'M15 5l-7 7 7 7' }))
      if (props.name === 'down') return h('svg', common, h('path', { d: 'M6 10l6 6 6-6' }))
      if (props.name === 'copy') return h('svg', common, h('rect', { x: 9, y: 9, width: 11, height: 11, rx: 2 }), h('path', { d: 'M5 15V5h10' }))
      if (props.name === 'export')
        return h(
          'svg',
          common,
          h('path', { d: 'M12 4v9M8.5 9.5L12 13l3.5-3.5' }),
          h('path', { d: 'M4.5 15v3.5A1.5 1.5 0 0 0 6 20h12a1.5 1.5 0 0 0 1.5-1.5V15' }),
        )
      if (props.name === 'chevron-right') return h('svg', common, h('path', { d: 'M9 5l7 7-7 7' }))
      if (props.name === 'chevron-down') return h('svg', common, h('path', { d: 'M5 9l7 7 7-7' }))
      if (props.name === 'chevron-up') return h('svg', common, h('path', { d: 'M5 15l7-7 7 7' }))
      if (props.name === 'archive')
        return h(
          'svg',
          common,
          h('path', { d: 'M4 8v11a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V8' }),
          h('path', { d: 'M3 4h18v4H3z' }),
          h('path', { d: 'M10 12h4' }),
        )
      return null
    }

    /* =========================================================== 数据访问层 */

    const apiJson = async (path, body) => {
      const options = body === undefined ? { method: 'GET' } : {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }
      const response = await fetch(API + path, options)
      const payload = await response.json().catch(() => ({}))
      if (!response.ok || payload.ok === false) throw new Error(payload.error || '请求失败：HTTP ' + response.status)
      return payload
    }

    const parseEvent = (line) => {
      const trimmed = line.trim()
      if (!trimmed.startsWith('data:')) return null
      try {
        return JSON.parse(trimmed.slice(5).trim())
      } catch {
        return null
      }
    }

    const subtitleOf = (agent) => {
      const prompt = String(agent.prompt || '').trim()
      if (prompt === '') return '还没写设定'
      const line = prompt.split('\n').find((item) => item.trim() !== '') || ''
      return line.trim().slice(0, 60)
    }

    const inherentReasoner = (model) => /reasoner/i.test(String(model || ''))

    const shortDate = (iso) => {
      const date = new Date(iso)
      if (Number.isNaN(date.getTime())) return ''
      const pad = (value) => String(value).padStart(2, '0')
      return (
        pad(date.getMonth() + 1) + '-' + pad(date.getDate()) + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes())
      )
    }

    const noteTitleOf = (note) => {
      const line = String(note || '')
        .split('\n')
        .map((item) => item.replace(/^[#>\-*\s]+/, '').trim())
        .find((item) => item !== '')
      if (!line) return ''
      return line.length > 26 ? line.slice(0, 26) + '…' : line
    }

    /* ================================================================ 编辑卡 */

    function Swatches(props) {
      const current = avatarIndex(props.agent)
      const isUpload = uploaded(props.agent)
      return h(
        'div',
        { className: 'aw-swatches' },
        AVATARS.map((item, index) =>
          h(
            'button',
            {
              key: 'sw' + index,
              type: 'button',
              className: 'aw-swatch',
              'data-on': !isUpload && index === current ? 'true' : 'false',
              title: '换这个头像',
              onClick: () => props.onPick('preset:' + index),
            },
            h(Avatar, { agent: { name: props.agent.name, avatar: 'preset:' + index }, size: 30 }),
          ),
        ),
      )
    }

    function Editor(props) {
      const agent = props.agent
      const [draft, setDraft] = useState(() => ({
        name: agent.name,
        subtitle: agent.subtitle || '',
        prompt: agent.prompt,
        model: agent.model || '',
        avatar: agent.avatar || '',
        thinking: agent.thinking === true,
        noteTitle: agent.noteTitle || '',
        opener: agent.opener || '',
      }))
      const [confirming, setConfirming] = useState(false)
      const [saved, setSaved] = useState('')
      const [making, setMaking] = useState(false)
      const [openerError, setOpenerError] = useState('')
      const first = useRef(true)
      const pending = useRef(null)
      const savedTimer = useRef(0)

      const save = (next) => {
        Promise.resolve(props.onPatch(agent.id, next))
          .then(() => {
            setSaved('已保存')
            clearTimeout(savedTimer.current)
            savedTimer.current = setTimeout(() => setSaved(''), 1500)
          })
          .catch(() => undefined)
      }

      useEffect(() => {
        if (first.current) {
          first.current = false
          return undefined
        }
        pending.current = draft
        const timer = setTimeout(() => {
          pending.current = null
          save(draft)
        }, 450)
        return () => clearTimeout(timer)
      }, [draft, agent.id, props.onPatch])

      useEffect(
        () => () => {
          clearTimeout(savedTimer.current)
          if (pending.current) props.onPatch(agent.id, pending.current)
        },
        [agent.id, props.onPatch],
      )

      const models = props.models || []
      const options = [''].concat(models)
      if (draft.model && options.indexOf(draft.model) < 0) options.push(draft.model)

      const pickFile = () => {
        const input = document.createElement('input')
        input.type = 'file'
        input.accept = 'image/*'
        input.style.display = 'none'
        document.body.appendChild(input)
        const cleanup = () => {
          try {
            input.remove()
          } catch {
            /* 已经没了 */
          }
        }
        input.oncancel = cleanup
        input.onchange = () => {
          const file = input.files && input.files[0]
          if (!file) {
            cleanup()
            return
          }
          const reader = new FileReader()
          reader.onload = () => {
            const image = new Image()
            image.onload = () => {
              const size = 128
              const canvas = document.createElement('canvas')
              canvas.width = size
              canvas.height = size
              const context = canvas.getContext('2d')
              const scale = Math.max(size / image.width, size / image.height)
              const width = image.width * scale
              const height = image.height * scale
              context.drawImage(image, (size - width) / 2, (size - height) / 2, width, height)
              setDraft((previous) => ({ ...previous, avatar: canvas.toDataURL('image/jpeg', 0.86) }))
              cleanup()
            }
            image.onerror = cleanup
            image.src = String(reader.result)
          }
          reader.onerror = cleanup
          reader.readAsDataURL(file)
        }
        input.click()
      }

      /* 跟随默认时也要按默认模型判断：默认是 reasoner 就同样关不掉 */
      const reasoner = inherentReasoner(draft.model || props.defaultModel)

      const makeOpener = async () => {
        setMaking(true)
        setOpenerError('')
        try {
          await props.onPatch(agent.id, draft)
          const text = await props.onMakeOpener(agent.id)
          if (text) setDraft((previous) => ({ ...previous, opener: text }))
          else setOpenerError('没生成出来，再点一次试试')
        } catch (problem) {
          setOpenerError(String(problem && problem.message ? problem.message : problem))
        } finally {
          setMaking(false)
        }
      }

      return h(
        'div',
        { className: 'aw-editor' },
        h(
          'div',
          { className: 'aw-editor-head' },
          h('button', { type: 'button', className: 'aw-iconbtn', title: '返回列表', onClick: props.onDone }, h(Icon, { name: 'back' })),
          h('span', { className: 'aw-editor-title' }, '编辑智能体'),
          h('span', { style: { flex: 1 } }),
          h('span', { className: 'aw-note' }, saved || '自动保存'),
        ),
        h(
          'div',
          { className: 'aw-field' },
          h(
            'div',
            { className: 'aw-label' },
            h('span', null, '头像'),
            h('button', { type: 'button', className: 'aw-linkbtn', onClick: pickFile }, '上传图片'),
          ),
          h(
            'div',
            { className: 'aw-avatar-row' },
            h(Avatar, { agent: { name: draft.name, avatar: draft.avatar }, size: 46 }),
            h(Swatches, {
              agent: { name: draft.name, avatar: draft.avatar },
              onPick: (value) => setDraft((previous) => ({ ...previous, avatar: value })),
            }),
          ),
        ),
        h(
          'div',
          { className: 'aw-field' },
          h('div', { className: 'aw-label' }, h('span', null, '名字')),
          h('input', {
            className: 'aw-input-line',
            value: draft.name,
            maxLength: 40,
            placeholder: '给它起个名字',
            onChange: (event) => setDraft((previous) => ({ ...previous, name: event.target.value })),
          }),
        ),
        h(
          'div',
          { className: 'aw-field' },
          h(
            'div',
            { className: 'aw-label' },
            h('span', null, '一句话简介'),
            h('span', { className: 'aw-note' }, '显示在左栏名字下面'),
          ),
          h('input', {
            className: 'aw-input-line',
            value: draft.subtitle,
            maxLength: 60,
            placeholder: '比如 场景拆解合伙人',
            onChange: (event) => setDraft((previous) => ({ ...previous, subtitle: event.target.value })),
          }),
        ),
        h(
          'div',
          { className: 'aw-field' },
          h(
            'div',
            { className: 'aw-label' },
            h('span', null, '提示词'),
            h(
              'span',
              { className: 'aw-note', style: draft.prompt.length > 18000 ? { color: 'var(--dsw-alias-state-warn-primary)' } : undefined },
              String(draft.prompt.length) + ' 字',
            ),
          ),
          h('textarea', {
            className: 'aw-input-line aw-prompt',
            value: draft.prompt,
            maxLength: 20000,
            placeholder: '它是谁、说话什么风格、擅长什么、有什么禁忌……\n写完直接和它说话就行，不用保存。',
            onChange: (event) => setDraft((previous) => ({ ...previous, prompt: event.target.value })),
          }),
        ),
        h(
          'div',
          { className: 'aw-field' },
          h(
            'div',
            { className: 'aw-label' },
            h('span', null, '开场白'),
            h(
              'button',
              { type: 'button', className: 'aw-linkbtn', onClick: makeOpener, disabled: making },
              making ? '生成中…' : draft.opener ? '重新生成' : '生成开场白',
            ),
          ),
          h('textarea', {
            className: 'aw-input-line aw-opener',
            value: draft.opener,
            maxLength: 400,
            placeholder: '点右上角「生成开场白」，让 AI 按设定写一句；留空就是它等你先开口。',
            onChange: (event) => setDraft((previous) => ({ ...previous, opener: event.target.value })),
          }),
          openerError === '' ? null : h('div', { className: 'aw-error-text' }, openerError),
          h('div', { className: 'aw-note' }, '有开场白时，新对话里它会先开口。'),
        ),
        h(
          'div',
          { className: 'aw-field' },
          h('div', { className: 'aw-label' }, h('span', null, '模型')),
          h(
            'select',
            {
              className: 'aw-input-line',
              value: draft.model,
              onChange: (event) => setDraft((previous) => ({ ...previous, model: event.target.value })),
            },
            options.map((item) =>
              h('option', { key: 'mo-' + item, value: item }, item === '' ? '跟随默认（' + (props.defaultModel || 'deepseek-chat') + '）' : item),
            ),
          ),
        ),
        h(
          'div',
          { className: 'aw-field' },
          h(
            'div',
            { className: 'aw-label' },
            h('span', null, '深度思考'),
            h(
              'span',
              { className: 'aw-note' },
              reasoner
                ? '这个模型自带思考，关不掉'
                : draft.thinking
                  ? '开 · 先想再说，慢一些'
                  : '关 · 直接回答，快一些',
            ),
          ),
          h(
            'button',
            {
              type: 'button',
              role: 'switch',
              'aria-checked': draft.thinking || reasoner ? 'true' : 'false',
              className: 'aw-switch',
              'data-on': draft.thinking || reasoner ? 'true' : 'false',
              disabled: reasoner,
              title: reasoner ? 'reasoner 模型固定开启思考' : '关掉之后回答更快，但复杂问题的推理会变浅',
              onClick: () => setDraft((previous) => ({ ...previous, thinking: previous.thinking !== true })),
            },
            h('span', { className: 'aw-knob' }),
          ),
        ),
        h(
          'div',
          { className: 'aw-field' },
          h(
            'div',
            { className: 'aw-label' },
            h('span', null, '听课复盘'),
            h('span', { className: 'aw-note' }, agent.note ? '已写 ' + agent.note.length + ' 字' : '还没写'),
          ),
          h('input', {
            className: 'aw-input-line',
            value: draft.noteTitle,
            maxLength: 60,
            placeholder: '这门课叫什么？比如 1X100场景拆解课',
            onChange: (event) => setDraft((previous) => ({ ...previous, noteTitle: event.target.value })),
          }),
          h(
            'div',
            { className: 'aw-note', style: { lineHeight: '1.7' } },
            draft.noteTitle.trim()
              ? '该智能体的认知能力来自《' + draft.noteTitle.trim() + '》，以下是课程复盘。'
              : '该智能体的认知能力来自这门课，以下是课程复盘。',
          ),
          h(
            'button',
            { type: 'button', className: 'aw-btn', onClick: () => props.onOpenNote(agent.id) },
            agent.note ? '打开复盘' : '写复盘',
          ),
        ),
        h(
          'div',
          { className: 'aw-editor-foot' },
          confirming
            ? [
                h('span', { key: 'ask', className: 'aw-note' }, '删掉它和它的对话？'),
                h('button', { key: 'yes', type: 'button', className: 'aw-btn danger', onClick: () => props.onDelete(agent.id) }, '确认删除'),
                h('button', { key: 'no', type: 'button', className: 'aw-btn', onClick: () => setConfirming(false) }, '算了'),
              ]
            : [
                h('button', { key: 'del', type: 'button', className: 'aw-btn danger', onClick: () => setConfirming(true) }, '删除'),
                h('span', { key: 'gap', style: { flex: 1 } }),
                h('button', { key: 'done', type: 'button', className: 'aw-btn primary', onClick: props.onDone }, '完成'),
              ],
        ),
      )
    }

    /* ================================================================ 设置卡 */

    function Settings(props) {
      const [key, setKey] = useState('')
      const [model, setModel] = useState(props.config.defaultModel || 'deepseek-chat')
      const [base, setBase] = useState(props.config.baseUrl || '')
      const [vault, setVault] = useState(props.config.vaultPath || '')
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')

      const submit = async () => {
        if (key.trim() === '' && props.config.hasKey !== true) {
          setError('先把 Key 粘进来')
          return
        }
        setBusy(true)
        setError('')
        try {
          const result = await props.onSave({ apiKey: key.trim(), defaultModel: model, baseUrl: base.trim(), vaultPath: vault.trim() })
          if (result && result.vaultError) {
            setError(result.vaultError)
            return
          }
          setKey('')
        } catch (problem) {
          setError(String(problem && problem.message ? problem.message : problem))
        } finally {
          setBusy(false)
        }
      }

      return h(
        'div',
        { className: 'aw-settings' },
        h(
          'div',
          { className: 'aw-card' },
          h('div', { className: 'aw-card-title' }, props.config.hasKey ? 'DeepSeek 设置' : '先放一把 DeepSeek Key'),
          h(
            'div',
            { className: 'aw-card-note' },
            props.config.hasKey
              ? '已保存一把（尾号 ' + (props.config.keyTail || '****') + '）。要换就粘一把新的。'
              : 'Key 只存在这台机器上，页面里看不到，也不会发给别的服务。',
          ),
          h('input', {
            className: 'aw-input-line',
            type: 'password',
            value: key,
            placeholder: props.config.hasKey ? '粘贴新的 Key（不改就留空）' : 'sk-...',
            onChange: (event) => setKey(event.target.value),
          }),
          h(
            'div',
            { className: 'aw-label' },
            h('span', null, '默认模型'),
          ),
          h(
            'select',
            { className: 'aw-input-line', value: model, onChange: (event) => setModel(event.target.value) },
            (props.models && props.models.length > 0 ? props.models : ['deepseek-chat', 'deepseek-reasoner']).map((item) =>
              h('option', { key: 'sm-' + item, value: item }, item),
            ),
          ),
          h(
            'details',
            { className: 'aw-details' },
            h('summary', null, '高级'),
            h('div', { className: 'aw-label', style: { marginTop: '8px' } }, h('span', null, '接口地址')),
            h('input', {
              className: 'aw-input-line',
              value: base,
              placeholder: 'https://api.deepseek.com',
              onChange: (event) => setBase(event.target.value),
            }),
            h('div', { className: 'aw-label', style: { marginTop: '8px' } }, h('span', null, '知识库位置')),
            h('input', {
              className: 'aw-input-line',
              value: vault,
              placeholder: 'D:\\Obsidian\\知识库',
              onChange: (event) => setVault(event.target.value),
            }),
            h('div', { className: 'aw-note', style: { marginTop: '2px' } }, '沉淀的 Markdown 会写到这下面，每个智能体一个文件夹。'),
          ),
          error === '' ? null : h('div', { className: 'aw-error-text' }, error),
          h(
            'div',
            { className: 'aw-card-foot' },
            props.onClose
              ? h('button', { type: 'button', className: 'aw-btn', onClick: props.onClose }, '返回')
              : null,
            h('span', { style: { flex: 1 } }),
            h('button', { type: 'button', className: 'aw-btn primary', disabled: busy, onClick: submit }, busy ? '保存中…' : '保存'),
          ),
        ),
      )
    }

    /* ================================================================ 对话区 */

    const Message = memo(function Message(props) {
      const message = props.message
      const [copied, setCopied] = useState(false)
      if (message.role === 'divider') {
        return h('div', { className: 'aw-divider' }, h('span', null, message.content))
      }
      if (message.role === 'user') {
        return h('div', { className: 'aw-user' }, message.content)
      }
      const copy = () => {
        try {
          navigator.clipboard.writeText(message.content)
          setCopied(true)
          setTimeout(() => setCopied(false), 1400)
        } catch {
          /* 剪贴板不可用就算了 */
        }
      }
      return h(
        'div',
        { className: 'aw-assistant' },
        message.opener ? h('div', { className: 'aw-opener-tag' }, '开场白') : null,
        message.reasoning
          ? h(
              'details',
              { className: 'aw-think' },
              h('summary', null, '思考过程'),
              h('div', { className: 'aw-think-body' }, message.reasoning),
            )
          : null,
        h(Markdown, { text: message.content }),
        h(
          'div',
          { className: 'aw-msg-tools' },
          h(
            'button',
            { type: 'button', className: 'aw-tool', title: '复制这条回答', onClick: copy },
            h(Icon, { name: 'copy', size: 13 }),
            copied ? '已复制' : '复制',
          ),
        ),
        message.stopped ? h('div', { className: 'aw-note', style: { marginTop: '2px' } }, '已停止') : null,
      )
    })

    function LiveMessage(props) {
      if (!props.text && !props.reasoning) {
        return h('div', { className: 'aw-thinking' }, h('i', null), h('i', null), h('i', null))
      }
      return h(
        'div',
        { className: 'aw-assistant' },
        props.reasoning ? h('div', { className: 'aw-think-live' }, props.reasoning) : null,
        props.text ? h(Markdown, { text: props.text + '\u258C' }) : null,
      )
    }

    function Composer(props) {
      const area = useRef(null)
      const busy = props.busy
      const length = String(props.value || '').length

      useEffect(() => {
        const node = area.current
        if (!node) return
        node.style.height = 'auto'
        node.style.height = Math.min(node.scrollHeight, 168) + 'px'
      }, [props.value])

      useEffect(() => {
        const node = area.current
        if (node) node.focus()
      }, [])

      const sendNow = () => {
        if (busy) return
        if (String(props.value || '').trim() === '') return
        props.onSend()
        if (area.current) area.current.focus()
      }

      const onKeyDown = (event) => {
        if (event.key !== 'Enter') return
        if (event.shiftKey) return
        if (event.nativeEvent && event.nativeEvent.isComposing) return
        if (event.keyCode === 229) return
        if (busy) return
        event.preventDefault()
        sendNow()
      }

      return h(
        'div',
        { className: 'aw-composer' },
        h(
          'div',
          { className: 'aw-box' },
          h('textarea', {
            ref: area,
            className: 'aw-input',
            rows: 1,
            value: props.value,
            maxLength: 8000,
            placeholder: props.placeholder || '说点什么…',
            onChange: (event) => props.onChange(event.target.value),
            onKeyDown,
          }),
          busy
            ? h('button', { type: 'button', className: 'aw-send aw-stop', title: '停止（Esc）', onClick: props.onStop }, h(Icon, { name: 'stop', size: 15 }))
            : h(
                'button',
                {
                  type: 'button',
                  className: 'aw-send',
                  title: '发送（Enter）',
                  disabled: length === 0,
                  onClick: sendNow,
                },
                h(Icon, { name: 'send', size: 16 }),
              ),
        ),
        h(
          'div',
          { className: 'aw-hint' },
          busy
            ? 'Esc 停止 · 可以接着写下一句'
            : length > 6000
              ? length + ' / 8000'
              : 'Enter 发送 · Shift+Enter 换行',
        ),
      )
    }

    function ExportDialog(props) {
      const state = props.state
      const busy = state.phase === 'loading' || state.phase === 'saving'
      const saved = state.phase === 'saved'
      const [confirmRegen, setConfirmRegen] = useState(false)
      const [copied, setCopied] = useState(false)
      const [opening, setOpening] = useState(false)
      const [openError, setOpenError] = useState('')

      const dirty = state.text.trim() !== '' && state.text !== state.origin
      const canSave = state.phase === 'ready' || state.phase === 'error'

      const copyPath = () => {
        try {
          navigator.clipboard.writeText(state.path || '')
          setCopied(true)
          setTimeout(() => setCopied(false), 1400)
        } catch {
          /* 剪贴板不可用就算了 */
        }
      }

      const regen = () => {
        if (dirty && !confirmRegen) {
          setConfirmRegen(true)
          return
        }
        setConfirmRegen(false)
        props.onRegen()
      }

      const openIt = async () => {
        setOpening(true)
        setOpenError('')
        try {
          await props.onOpen(state.path || '')
        } catch (problem) {
          setOpenError(String(problem && problem.message ? problem.message : problem))
        } finally {
          setOpening(false)
        }
      }

      return h(
        'div',
        {
          className: 'aw-overlay',
          onMouseDown: (event) => {
            if (event.target === event.currentTarget && !busy) props.onClose()
          },
        },
        h(
          'div',
          { className: 'aw-dialog' },
          h(
            'div',
            { className: 'aw-dialog-head' },
            h('div', { className: 'aw-dialog-title' }, saved ? '已经存好了' : '沉淀到 Obsidian'),
            h('div', { className: 'aw-dialog-path' }, saved ? state.path : props.target),
          ),
          saved
            ? h(
                'div',
                { className: 'aw-dialog-done' },
                h('div', { className: 'aw-dialog-ok' }, 'Markdown 已写进知识库。'),
                openError !== '' ? h('div', { className: 'aw-error-text' }, openError) : null,
                h(
                  'div',
                  { className: 'aw-dialog-actions' },
                  h(
                    'button',
                    { type: 'button', className: 'aw-btn primary', onClick: openIt, disabled: opening },
                    opening ? '正在打开…' : '在 Obsidian 里打开',
                  ),
                  h('button', { type: 'button', className: 'aw-btn', onClick: copyPath }, copied ? '已复制' : '复制路径'),
                  h('button', { type: 'button', className: 'aw-btn', onClick: props.onClose }, '关闭'),
                ),
              )
            : state.phase === 'loading'
              ? h(
                  'div',
                  { className: 'aw-dialog-loading' },
                  h('i', null),
                  h('i', null),
                  h('i', null),
                  h('span', null, '正在把最近的对话整理成结论…'),
                )
              : h('textarea', {
                  className: 'aw-dialog-text',
                  value: state.text,
                  placeholder: '结论（可以自己改，也会原样写进文档）',
                  onChange: (event) => props.onText(event.target.value),
                }),
          saved ? null : state.error ? h('div', { className: 'aw-error-text' }, state.error) : null,
          saved
            ? null
            : h(
                'div',
                { className: 'aw-dialog-scope' },
                '结论只参考最近 40 条对话；导出的 Markdown 里是全部原文' + (state.text.trim() === '' ? '。' : '。'),
              ),
          saved
            ? null
            : h(
                'div',
                { className: 'aw-dialog-foot' },
                confirmRegen
                  ? [
                      h('span', { key: 'ask', className: 'aw-note' }, '重新生成会覆盖你改过的内容'),
                      h('button', { key: 'yes', type: 'button', className: 'aw-btn danger', onClick: regen }, '覆盖'),
                      h('button', { key: 'no', type: 'button', className: 'aw-btn', onClick: () => setConfirmRegen(false) }, '算了'),
                    ]
                  : [
                      h('button', { key: 'cancel', type: 'button', className: 'aw-btn', onClick: props.onClose, disabled: state.phase === 'saving' }, '取消'),
                      h('button', { key: 'regen', type: 'button', className: 'aw-btn', onClick: regen, disabled: busy }, '重新生成'),
                      h(
                        'button',
                        {
                          key: 'save',
                          type: 'button',
                          className: 'aw-btn primary',
                          onClick: () => props.onSave(state.text),
                          disabled: !canSave || state.text.trim() === '',
                          title: state.text.trim() === '' ? '先写一句结论' : '写进知识库',
                        },
                        state.phase === 'saving' ? '保存中…' : '保存',
                      ),
                    ],
              ),
        ),
      )
    }

    function NoteDialog(props) {
      const agent = props.agent
      const [text, setText] = useState(agent.note || '')
      const [status, setStatus] = useState('idle')
      const first = useRef(true)
      const pending = useRef(null)
      const mounted = useRef(true)
      const title = agent.noteTitle || noteTitleOf(agent.note)

      useEffect(() => {
        mounted.current = true
        return () => {
          mounted.current = false
        }
      }, [])

      useEffect(() => {
        if (first.current) {
          first.current = false
          return undefined
        }
        if (text === (agent.note || '')) return undefined
        pending.current = text
        const timer = setTimeout(async () => {
          pending.current = null
          setStatus('saving')
          const ok = await props.onNote(agent.id, text)
          if (!mounted.current) return
          setStatus(ok ? 'saved' : 'error')
          if (ok) {
            setTimeout(() => {
              if (mounted.current) setStatus('idle')
            }, 1600)
          }
        }, 550)
        return () => clearTimeout(timer)
      }, [text, agent.id, props.onNote])

      useEffect(() => {
        if (pending.current !== null) return
        const next = agent.note || ''
        setText((current) => (current === next ? current : next))
      }, [agent.note])

      useEffect(
        () => () => {
          if (pending.current !== null) props.onNote(agent.id, pending.current)
        },
        [agent.id, props.onNote],
      )

      return h(
        'div',
        {
          className: 'aw-overlay',
          onMouseDown: (event) => {
            if (event.target === event.currentTarget) props.onClose()
          },
        },
        h(
          'div',
          { className: 'aw-dialog aw-dialog-note' },
          h(
            'div',
            { className: 'aw-dialog-head' },
            h('div', { className: 'aw-dialog-title' }, title || '听课复盘'),
            h(
              'div',
              { className: 'aw-dialog-path' },
              agent.noteTitle.trim()
                ? '该智能体的认知能力来自《' + agent.noteTitle.trim() + '》，以下是课程复盘。'
                : '该智能体的认知能力来自这门课，以下是课程复盘。',
            ),
          ),
          h('textarea', {
            className: 'aw-dialog-text aw-note-text',
            value: text,
            placeholder: '这节课讲了什么、我记住了什么、打算怎么用……',
            onChange: (event) => setText(event.target.value),
          }),
          h(
            'div',
            { className: 'aw-dialog-foot' },
            h(
              'span',
              { className: 'aw-note' },
              status === 'saving'
                ? '保存中…'
                : status === 'saved'
                  ? '已保存'
                  : status === 'error'
                    ? '没存上，改一下会自动再试'
                    : '自动保存 · 只存在本机',
            ),
            h('span', { style: { flex: 1 } }),
            h('button', { type: 'button', className: 'aw-btn', onClick: props.onClose }, '关闭'),
          ),
        ),
      )
    }

    function ChatPane(props) {
      const agent = props.agent
      const messages = props.messages || []
      const stream = props.stream || null
      const scroll = useRef(null)
      const pinned = useRef(true)
      const [atBottom, setAtBottom] = useState(true)
      const [asking, setAsking] = useState(false)

      const onScroll = () => {
        const node = scroll.current
        if (!node) return
        const near = node.scrollHeight - node.scrollTop - node.clientHeight < 90
        pinned.current = near
        setAtBottom(near)
      }

      useEffect(() => {
        const node = scroll.current
        if (!node || !pinned.current) return
        node.scrollTop = node.scrollHeight
      }, [messages.length, stream ? stream.text : '', atBottom])

      useEffect(() => {
        const node = scroll.current
        if (!node) return
        node.scrollTop = node.scrollHeight
        pinned.current = true
        setAtBottom(true)
      }, [agent.id])

      const jump = () => {
        const node = scroll.current
        if (!node) return
        node.scrollTop = node.scrollHeight
        pinned.current = true
        setAtBottom(true)
      }

      const empty = messages.length === 0 && !stream
      const subtitle = subtitleOf(agent)
      const model = agent.model || props.defaultModel
      const thinking = agent.thinking === true || inherentReasoner(model)

      return h(
        'div',
        { className: 'aw-chat' },
        h(
          'div',
          { className: 'aw-head' },
          h(Avatar, { agent, size: 26 }),
          h(
            'div',
            { className: 'aw-head-text' },
            h('div', { className: 'aw-head-name' }, agent.name),
            h('div', { className: 'aw-head-sub' }, model + (thinking ? ' · 深度思考' : '')),
          ),
          h('span', { style: { flex: 1 } }),
          h(
            'button',
            {
              type: 'button',
              className: 'aw-toolbtn',
              title:
                messages.length === 0
                  ? '聊几句再归档'
                  : stream !== null
                    ? '等这句回答完再归档'
                    : '结束这次练习并归档',
              disabled: messages.length === 0 || stream !== null || props.archiving,
              onClick: () => props.onArchive(agent.id),
            },
            h(Icon, { name: 'archive', size: 14 }),
            props.archiving ? '归档中' : '归档',
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'aw-toolbtn',
              title:
                messages.length === 0
                  ? '先聊几句，才能沉淀'
                  : stream !== null
                    ? '等这句回答完再沉淀'
                    : '把这段对话沉淀到 Obsidian',
              disabled: messages.length === 0 || stream !== null,
              onClick: () => props.onExport(agent.id),
            },
            h(Icon, { name: 'export', size: 14 }),
            '沉淀',
          ),
          messages.length > 0 && !stream
            ? asking
              ? h(
                  'div',
                  { className: 'aw-confirm' },
                  h('span', null, '清空这段对话？'),
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'aw-btn danger',
                      onClick: () => {
                        setAsking(false)
                        props.onClear()
                      },
                    },
                    '清空',
                  ),
                  h('button', { type: 'button', className: 'aw-btn', onClick: () => setAsking(false) }, '算了'),
                )
              : h(
                  'button',
                  { type: 'button', className: 'aw-iconbtn', title: '清空这段对话', onClick: () => setAsking(true) },
                  h(Icon, { name: 'clear' }),
                )
            : null,
          h('button', { type: 'button', className: 'aw-iconbtn', title: '编辑设定', onClick: props.onEdit }, h(Icon, { name: 'pencil' })),
        ),
        h(
          'div',
          { className: 'aw-scroll', ref: scroll, onScroll },
          empty
            ? agent.opener
              ? h(
                  'div',
                  { className: 'aw-thread' },
                  h(Message, {
                    key: 'opener',
                    message: { id: 'opener', role: 'assistant', content: agent.opener, opener: true, at: '' },
                  }),
                  h('div', { className: 'aw-hint', style: { paddingTop: '2px' } }, '它在等你开口。'),
                )
              : h(
                  'div',
                  { className: 'aw-empty' },
                  h(Avatar, { agent, size: 52 }),
                  h('div', { className: 'aw-empty-title' }, '和' + agent.name + '聊点什么'),
                  h('div', { className: 'aw-empty-note' }, subtitle === '还没写设定' ? '它还没有设定，先给它写一段提示词，它就知道自己是谁了。' : '它现在按这段设定说话：'),
                  subtitle === '还没写设定'
                    ? h('button', { type: 'button', className: 'aw-btn primary', style: { marginTop: '4px' }, onClick: props.onEdit }, '写提示词')
                    : h('div', { className: 'aw-prompt-preview' }, subtitle),
                )
            : h(
                'div',
                { className: 'aw-thread' },
                messages.map((message) => h(Message, { key: message.id, message })),
                stream ? h(LiveMessage, { text: stream.text, reasoning: stream.reasoning }) : null,
                props.error
                  ? h(
                      'div',
                      { className: 'aw-error-row' },
                      h('span', null, props.error),
                      h('button', { type: 'button', className: 'aw-btn', onClick: props.onRetry }, '重试'),
                    )
                  : null,
              ),
        ),
        atBottom
          ? null
          : h('button', { type: 'button', className: 'aw-jump', title: '回到底部', onClick: jump }, h(Icon, { name: 'down', size: 16 })),
        h(Composer, {
          value: props.draft,
          busy: stream !== null,
          placeholder: '和' + agent.name + '说点什么…',
          onChange: props.onDraft,
          onSend: props.onSend,
          onStop: props.onStop,
        }),
      )
    }

    function ArchivePane(props) {
      const session = props.session
      const messages = session.messages || []
      const scroll = useRef(null)

      useEffect(() => {
        const node = scroll.current
        if (node) node.scrollTop = node.scrollHeight
      }, [session.id])

      const count = messages.filter((message) => message.role !== 'divider').length

      return h(
        'div',
        { className: 'aw-chat' },
        h(
          'div',
          { className: 'aw-head' },
          h(
            'div',
            { className: 'aw-head-text' },
            h('div', { className: 'aw-head-name' }, session.title || '未命名练习'),
            h(
              'div',
              { className: 'aw-head-sub' },
              session.agentName + ' · 归档于 ' + shortDate(session.archivedAt) + ' · ' + count + ' 条',
            ),
          ),
          h('span', { style: { flex: 1 } }),
          h(
            'button',
            { type: 'button', className: 'aw-toolbtn', title: '把这段练习沉淀到 Obsidian', onClick: props.onExport },
            h(Icon, { name: 'export', size: 14 }),
            '沉淀',
          ),
          h('button', { type: 'button', className: 'aw-toolbtn', onClick: props.onBack }, '回到当前练习'),
        ),
        h(
          'div',
          { className: 'aw-scroll', ref: scroll },
          h(
            'div',
            { className: 'aw-thread' },
            h('div', { className: 'aw-archive-tip' }, '这是归档的练习，只读。'),
            messages.map((message) => h(Message, { key: message.id, message })),
          ),
        ),
      )
    }

    /* ================================================================ 主面板 */

    const STYLE = `
.aw-root{position:relative;height:100%;min-height:520px;display:grid;grid-template-columns:minmax(236px,1fr) minmax(0,2fr);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);overflow:hidden;font-size:13px}
.aw-root *{box-sizing:border-box}
.aw-rail{display:flex;flex-direction:column;min-width:0;min-height:0;border-right:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}
.aw-rail-head{display:flex;align-items:center;gap:8px;padding:15px 12px 8px 16px;flex:0 0 auto}
.aw-rail-title{font-size:12px;font-weight:600;letter-spacing:.06em;color:var(--dsw-alias-label-secondary);flex:1}
.aw-count{font-size:11px;color:var(--dsw-alias-label-secondary);opacity:.72}
.aw-rail-list{flex:1;min-height:0;overflow-y:auto;padding:2px 8px 6px;display:flex;flex-direction:column;gap:1px}
.aw-item{position:relative;display:flex;align-items:center;gap:10px;padding:8px 10px 8px 12px;border-radius:9px;border:none;background:transparent;color:inherit;text-align:left;cursor:pointer;width:100%;font:inherit;transition:background .12s ease}
.aw-item:hover{background:var(--dsw-alias-bg-layer-2)}
.aw-item[data-active="true"]{background:var(--dsw-alias-bg-layer-2)}
.aw-item[data-active="true"]::before{content:"";position:absolute;left:1px;top:12px;bottom:12px;width:2.5px;border-radius:2px;background:var(--dsw-alias-brand-primary)}
.aw-item-text{min-width:0;flex:1}
.aw-item-name{font-size:13.5px;font-weight:500;line-height:1.35;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.aw-item-sub{font-size:11.5px;color:var(--dsw-alias-label-secondary);line-height:1.4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px}
.aw-new{margin:6px 10px 12px;padding:9px 12px;border-radius:9px;border:1px dashed var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12.5px;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:6px;flex:0 0 auto;transition:border-color .14s ease,color .14s ease,background .14s ease}
.aw-new:hover{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-layer-2)}
.aw-chat{position:relative;display:flex;flex-direction:column;min-width:0;min-height:0;background:var(--dsw-alias-bg-base)}
.aw-head{flex:0 0 auto;display:flex;align-items:center;gap:10px;padding:10px 16px;border-bottom:1px solid var(--dsw-alias-border-l1);min-height:56px}
.aw-head-text{min-width:0}
.aw-head-name{font-size:13.5px;font-weight:600;line-height:1.35;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:280px}
.aw-head-sub{font-size:11px;color:var(--dsw-alias-label-secondary);line-height:1.4;margin-top:1px}
.aw-iconbtn{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:8px;border:none;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;transition:background .12s ease,color .12s ease}
.aw-iconbtn:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.aw-scroll{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain}
.aw-thread{max-width:720px;margin:0 auto;padding:24px 22px 10px;display:flex;flex-direction:column;gap:22px}
.aw-user{align-self:flex-end;max-width:84%;padding:9px 13px;border-radius:15px 15px 4px 15px;background:var(--dsw-alias-bg-layer-2);font-size:13.5px;line-height:1.72;white-space:pre-wrap;word-break:break-word}
@supports (background:color-mix(in srgb,red 10%,transparent)){.aw-user{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 9%,transparent)}}
.aw-assistant{font-size:13.5px;line-height:1.78;word-break:break-word}
.aw-divider{align-self:center;display:flex;align-items:center;gap:10px;width:100%;font-size:11px;color:var(--dsw-alias-label-secondary);opacity:.9}
.aw-divider::before,.aw-divider::after{content:"";height:1px;flex:1;background:var(--dsw-alias-border-l1)}
.aw-md>*:first-child{margin-top:0}
.aw-md>*:last-child{margin-bottom:0}
.aw-md p{margin:0 0 11px}
.aw-md h3,.aw-md h4,.aw-md h5{margin:16px 0 7px;font-weight:600;line-height:1.5}
.aw-md h3{font-size:15.5px}.aw-md h4{font-size:14.5px}.aw-md h5{font-size:13.5px}
.aw-md ul,.aw-md ol{margin:0 0 11px;padding-left:19px}
.aw-md li{margin:3px 0}
.aw-md code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:.88em;background:var(--dsw-alias-bg-layer-2);padding:1.5px 5px;border-radius:5px}
.aw-md a{color:var(--dsw-alias-brand-primary);text-decoration:none}
.aw-md a:hover{text-decoration:underline}
.aw-md blockquote{margin:0 0 11px;padding:1px 0 1px 11px;border-left:2.5px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary)}
.aw-md table{width:100%;border-collapse:collapse;margin:0 0 12px;font-size:12.5px}
.aw-md th,.aw-md td{border:1px solid var(--dsw-alias-border-l1);padding:5px 9px;text-align:left;vertical-align:top}
.aw-md th{background:var(--dsw-alias-bg-layer-2);font-weight:600}
.aw-msg-tools{display:flex;gap:4px;margin-top:5px;opacity:0;transition:opacity .14s ease}
.aw-assistant:hover .aw-msg-tools,.aw-msg-tools:focus-within{opacity:1}
.aw-tool{border:none;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;padding:2px 6px;border-radius:5px;cursor:pointer;display:inline-flex;align-items:center;gap:4px}
.aw-tool:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.aw-md hr{border:none;border-top:1px solid var(--dsw-alias-border-l1);margin:14px 0}
.aw-code{margin:0 0 11px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;overflow:hidden;background:var(--dsw-alias-bg-layer-1)}
.aw-code-head{display:flex;align-items:center;justify-content:space-between;padding:5px 10px;border-bottom:1px solid var(--dsw-alias-border-l1);font-size:10.5px;color:var(--dsw-alias-label-secondary)}
.aw-code-copy{border:none;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:10.5px;cursor:pointer;padding:2px 4px;border-radius:4px}
.aw-code-copy:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.aw-code pre{margin:0;padding:11px 13px;overflow:auto;font-size:12.5px;line-height:1.65;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.aw-code pre code{background:none;padding:0;font-size:inherit}
.aw-think{margin:0 0 10px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.aw-think summary{cursor:pointer;user-select:none;opacity:.85}
.aw-think-body{margin-top:6px;padding:8px 10px;border-left:2px solid var(--dsw-alias-border-l2);white-space:pre-wrap;line-height:1.7;max-height:220px;overflow:auto}
.aw-think-live{margin:0 0 8px;font-size:12px;color:var(--dsw-alias-label-secondary);opacity:.8;white-space:pre-wrap;line-height:1.65;max-height:120px;overflow:auto}
.aw-thinking{display:flex;gap:5px;align-items:center;height:20px}
.aw-thinking i{width:5px;height:5px;border-radius:50%;background:var(--dsw-alias-label-secondary);opacity:.45;animation:aw-bounce 1.1s ease-in-out infinite}
.aw-thinking i:nth-child(2){animation-delay:.14s}
.aw-thinking i:nth-child(3){animation-delay:.28s}
@keyframes aw-bounce{0%,70%,100%{transform:translateY(0);opacity:.35}35%{transform:translateY(-3px);opacity:.8}}
.aw-composer{flex:0 0 auto;padding:8px 18px 12px}
.aw-box{max-width:720px;margin:0 auto;display:flex;align-items:flex-end;gap:8px;padding:8px 8px 8px 13px;border:1px solid var(--dsw-alias-border-l2);border-radius:20px;background:var(--dsw-alias-bg-layer-1);transition:border-color .16s ease,box-shadow .16s ease}
.aw-box:focus-within{border-color:var(--dsw-alias-brand-primary);box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-brand-primary) 11%,transparent)}
.aw-input{flex:1;min-height:22px;max-height:168px;border:none;background:transparent;color:inherit;font:inherit;font-size:13.5px;line-height:1.62;resize:none;outline:none;padding:3px 0;overflow-y:auto}
.aw-input::placeholder{color:var(--dsw-alias-label-secondary);opacity:.7}
.aw-send{width:31px;height:31px;border-radius:50%;border:none;background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-bg-base);display:flex;align-items:center;justify-content:center;cursor:pointer;flex:0 0 auto;transition:opacity .14s ease,transform .14s ease}
.aw-send:disabled{opacity:.32;cursor:default}
.aw-send:not(:disabled):hover{transform:scale(1.05)}
.aw-stop{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);border:1px solid var(--dsw-alias-border-l2)}
.aw-hint{max-width:720px;margin:6px auto 0;text-align:center;font-size:11px;color:var(--dsw-alias-label-secondary);opacity:.8}
.aw-empty{flex:1;min-height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:9px;padding:40px 28px;text-align:center}
.aw-empty-title{font-size:16px;font-weight:600;margin-top:4px}
.aw-empty-note{font-size:12.5px;color:var(--dsw-alias-label-secondary);max-width:420px;line-height:1.8}
.aw-prompt-preview{margin-top:4px;max-width:460px;max-height:140px;overflow:auto;font-size:12px;line-height:1.75;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:11px;padding:11px 13px;white-space:pre-wrap;text-align:left}
.aw-jump{position:absolute;left:50%;transform:translateX(-50%);bottom:86px;width:30px;height:30px;border-radius:50%;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-overlay);color:var(--dsw-alias-label-secondary);display:flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.12);z-index:3}
.aw-error-row{display:flex;align-items:center;gap:10px;font-size:12.5px;color:var(--dsw-alias-state-error-primary);padding:9px 11px;border-radius:9px;border:1px solid color-mix(in srgb,var(--dsw-alias-state-error-primary) 28%,transparent)}
.aw-editor{flex:1;min-height:0;overflow-y:auto;padding:12px 14px 16px;display:flex;flex-direction:column;gap:13px}
.aw-editor-head{display:flex;align-items:center;gap:8px;margin-bottom:2px}
.aw-editor-title{font-size:12.5px;font-weight:600}
.aw-field{display:flex;flex-direction:column;gap:6px}
.aw-label{font-size:11px;color:var(--dsw-alias-label-secondary);display:flex;align-items:center;justify-content:space-between;gap:8px}
.aw-input-line{width:100%;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-base);color:inherit;font:inherit;font-size:12.5px;padding:7px 9px;outline:none;transition:border-color .14s ease}
.aw-input-line:focus{border-color:var(--dsw-alias-brand-primary)}
.aw-prompt{min-height:148px;resize:vertical;line-height:1.72;font-size:12.5px}
.aw-avatar-row{display:flex;align-items:center;gap:11px;flex-wrap:wrap}
.aw-swatches{display:grid;grid-template-columns:repeat(6,1fr);gap:6px;flex:1;min-width:170px}
.aw-swatch{border:none;padding:0;background:none;cursor:pointer;line-height:0;border-radius:50%;opacity:.88;transition:opacity .12s ease}
.aw-swatch:hover{opacity:1}
.aw-swatch[data-on="true"]{opacity:1;box-shadow:0 0 0 2px var(--dsw-alias-bg-base),0 0 0 3.5px var(--dsw-alias-brand-primary)}
.aw-linkbtn{border:none;background:none;padding:0;color:var(--dsw-alias-brand-primary);font:inherit;font-size:11px;cursor:pointer}
.aw-editor-foot{display:flex;align-items:center;gap:8px;margin-top:auto;padding-top:6px}
.aw-btn{border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-base);color:inherit;font:inherit;font-size:12px;padding:6px 11px;border-radius:7px;cursor:pointer;white-space:nowrap}
.aw-btn:hover{background:var(--dsw-alias-bg-layer-2)}
.aw-btn:disabled{opacity:.55;cursor:default}
.aw-btn.primary{background:var(--dsw-alias-brand-primary);border-color:transparent;color:var(--dsw-alias-bg-base)}
.aw-btn.primary:hover{filter:brightness(1.05)}
.aw-btn.danger{color:var(--dsw-alias-state-error-primary)}
.aw-note{font-size:10.5px;color:var(--dsw-alias-label-secondary);opacity:.85}
.aw-settings{flex:1;min-height:0;overflow-y:auto;display:flex;align-items:center;justify-content:center;padding:32px 24px}
.aw-card{width:100%;max-width:400px;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:13px;padding:20px;display:flex;flex-direction:column;gap:10px}
.aw-card-title{font-size:14.5px;font-weight:600}
.aw-card-note{font-size:12px;line-height:1.75;color:var(--dsw-alias-label-secondary)}
.aw-card-foot{display:flex;align-items:center;gap:8px;margin-top:6px}
.aw-details summary{cursor:pointer;font-size:11px;color:var(--dsw-alias-label-secondary);list-style:none}
.aw-details summary::-webkit-details-marker{display:none}
.aw-error-text{font-size:12px;color:var(--dsw-alias-state-error-primary);line-height:1.6}
.aw-toast{position:absolute;left:50%;bottom:96px;transform:translateX(-50%);background:var(--dsw-alias-bg-overlay);color:var(--dsw-alias-label-primary);border:1px solid var(--dsw-alias-border-l2);border-radius:9px;padding:7px 13px;font-size:12px;box-shadow:0 6px 20px rgba(0,0,0,.14);z-index:5;pointer-events:none}
.aw-dot{width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-brand-primary);flex:0 0 auto;animation:aw-pulse 1.2s ease-in-out infinite}
@keyframes aw-pulse{0%,100%{opacity:.25}50%{opacity:1}}
.aw-confirm{display:flex;align-items:center;gap:6px;font-size:11.5px;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.aw-confirm .aw-btn{padding:4px 8px;font-size:11.5px}
.aw-booting{grid-column:1 / -1;display:flex;align-items:center;justify-content:center;height:100%;font-size:12.5px;color:var(--dsw-alias-label-secondary)}
.aw-fatal{grid-column:1 / -1;display:flex;align-items:center;justify-content:center;height:100%;padding:40px;font-size:12.5px;line-height:1.9;color:var(--dsw-alias-state-error-primary);text-align:center}
.aw-switch{position:relative;width:38px;height:22px;border-radius:999px;padding:0;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);cursor:pointer;transition:background .16s ease,border-color .16s ease;flex:0 0 auto}
.aw-switch[data-on="true"]{background:var(--dsw-alias-brand-primary);border-color:transparent}
.aw-switch:disabled{cursor:default;opacity:.78}
.aw-knob{position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:var(--dsw-alias-bg-base);border:1px solid var(--dsw-alias-border-l2);transition:transform .16s ease,border-color .16s ease}
.aw-switch[data-on="true"] .aw-knob{transform:translateX(16px);border-color:transparent}
.aw-iconbtn:disabled{opacity:.32;cursor:default;background:transparent;color:var(--dsw-alias-label-secondary)}
.aw-toolbtn{display:inline-flex;align-items:center;gap:5px;border:none;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11.5px;padding:5px 8px;border-radius:7px;cursor:pointer;flex:0 0 auto}
.aw-toolbtn:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.aw-toolbtn:disabled{opacity:.4;cursor:default;background:transparent}
.aw-overlay{position:absolute;inset:0;background:color-mix(in srgb,var(--dsw-alias-bg-base) 55%,transparent);display:flex;align-items:center;justify-content:center;padding:24px;z-index:8}
.aw-dialog{width:100%;max-width:520px;max-height:100%;overflow-y:auto;display:flex;flex-direction:column;gap:10px;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l2);border-radius:14px;padding:16px;box-shadow:0 18px 48px rgba(0,0,0,.18)}
.aw-dialog-scope{font-size:11px;line-height:1.6;color:var(--dsw-alias-label-secondary);opacity:.9}
.aw-dialog-done{display:flex;flex-direction:column;gap:10px;padding:6px 0 2px}
.aw-dialog-ok{font-size:12.5px;line-height:1.7}
.aw-dialog-actions{display:flex;align-items:center;gap:8px}
.aw-dialog-head{display:flex;flex-direction:column;gap:4px}
.aw-dialog-title{font-size:14px;font-weight:600}
.aw-dialog-path{font-size:11px;color:var(--dsw-alias-label-secondary);line-height:1.6;word-break:break-all}
.aw-dialog-text{width:100%;min-height:220px;flex:1;resize:vertical;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-base);color:inherit;font:inherit;font-size:12.5px;line-height:1.75;padding:9px 11px;outline:none}
.aw-dialog-text:focus{border-color:var(--dsw-alias-brand-primary)}
.aw-dialog-loading{display:flex;align-items:center;gap:6px;min-height:120px;font-size:12.5px;color:var(--dsw-alias-label-secondary)}
.aw-dialog-loading i{width:5px;height:5px;border-radius:50%;background:var(--dsw-alias-label-secondary);opacity:.4;animation:aw-bounce 1.1s ease-in-out infinite}
.aw-dialog-loading i:nth-child(2){animation-delay:.14s}
.aw-dialog-loading i:nth-child(3){animation-delay:.28s;margin-right:4px}
.aw-dialog-foot{display:flex;align-items:center;justify-content:flex-end;gap:8px}
.aw-rail-body{flex:1;min-height:0;display:flex;flex-direction:column}
.aw-item-wrap{display:flex;flex-direction:column;min-width:0}
.aw-item-count{display:inline-flex;align-items:center;gap:4px;align-self:flex-start;margin-top:1px;border:none;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:10.5px;line-height:1.4;padding:2px 5px;border-radius:6px;cursor:pointer;flex:0 0 auto;white-space:nowrap;opacity:.85}
.aw-item-count:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-brand-primary);opacity:1}
.aw-item-count-label{font-weight:600}
.aw-item-count-value{font-weight:400}
.aw-item-archive{padding:2px 4px 8px 42px;display:flex;flex-direction:column;gap:1px}
.aw-archive-empty{font-size:11px;color:var(--dsw-alias-label-secondary);opacity:.85;padding:6px 8px;line-height:1.7}
.aw-archive-item{display:flex;align-items:center;gap:2px;border-radius:8px;padding:0 2px}
.aw-archive-item:hover{background:var(--dsw-alias-bg-layer-2)}
.aw-archive-item[data-active="true"]{background:var(--dsw-alias-bg-layer-2)}
.aw-archive-open{display:flex;flex-direction:column;gap:2px;align-items:flex-start;border:none;background:transparent;color:inherit;font:inherit;text-align:left;padding:7px 6px;cursor:pointer;flex:1;min-width:0}
.aw-archive-editbtn{border:none;background:transparent;color:var(--dsw-alias-label-secondary);padding:4px;border-radius:5px;cursor:pointer;flex:0 0 auto;opacity:.55}
.aw-archive-editbtn:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-brand-primary);opacity:1}
.aw-archive-edit{display:flex;flex-direction:column;gap:5px;padding:6px 4px 8px}
.aw-archive-edit .aw-input-line{font-size:12px}
.aw-archive-edit-foot{display:flex;gap:6px}
.aw-archive-edit-foot .aw-btn{padding:4px 9px;font-size:11.5px}
.aw-archive-item-title{font-size:12.5px;line-height:1.4;max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.aw-archive-item-sub{font-size:10.5px;color:var(--dsw-alias-label-secondary);opacity:.85}
.aw-archive-tip{font-size:11px;color:var(--dsw-alias-label-secondary);text-align:center;padding:2px 0 10px;border-bottom:1px dashed var(--dsw-alias-border-l1)}
.aw-opener-tag{font-size:10px;letter-spacing:.05em;color:var(--dsw-alias-label-secondary);margin-bottom:4px}
.aw-opener{min-height:64px;resize:vertical;line-height:1.7;font-size:12.5px}
`

    class Guard extends React.Component {
      constructor(props) {
        super(props)
        this.state = { error: '' }
      }

      static getDerivedStateFromError(problem) {
        return { error: String(problem && problem.message ? problem.message : problem) }
      }

      render() {
        if (this.state.error !== '') {
          return h(
            'div',
            { className: 'aw-fatal' },
            '智能体工作台渲染出错了：' + this.state.error + '。刷新页面再试一次。',
          )
        }
        return this.props.children
      }
    }

    function Workbench() {
      const [ready, setReady] = useState(false)
      const [fatal, setFatal] = useState('')
      const [agents, setAgents] = useState([])
      const [activeId, setActiveId] = useState('')
      const [threads, setThreads] = useState({})
      const [streams, setStreams] = useState({})
      const [drafts, setDrafts] = useState({})
      const [errors, setErrors] = useState({})
      const [editingId, setEditingId] = useState('')
      const [config, setConfig] = useState({ hasKey: false, keyTail: '', baseUrl: '', defaultModel: 'deepseek-chat' })
      const [models, setModels] = useState([])
      const [settingsOpen, setSettingsOpen] = useState(false)
      const [toast, setToast] = useState('')
      const [exportState, setExportState] = useState({ open: false, phase: 'idle', agentId: '', text: '', origin: '', error: '', path: '' })
      const [noteDialogId, setNoteDialogId] = useState('')
      const [archive, setArchive] = useState([])
      const [trainingCount, setTrainingCount] = useState(0)
      const [sessionId, setSessionId] = useState('')
      const [viewing, setViewing] = useState(null)
      const [expandedId, setExpandedId] = useState('')
      const [editingArchiveId, setEditingArchiveId] = useState('')
      const [titleDraft, setTitleDraft] = useState('')
      const [savingTitle, setSavingTitle] = useState(false)
      const [archiving, setArchiving] = useState(false)

      const loaded = useRef(new Set())
      const aborters = useRef(new Map())
      const alive = useRef(true)
      const toastTimer = useRef(0)
      const exportToken = useRef(0)
      const exportAgent = useRef('')
      const exportSession = useRef('')

      const say = useCallback((text) => {
        setToast(text)
        clearTimeout(toastTimer.current)
        toastTimer.current = setTimeout(() => setToast(''), 2200)
      }, [])

      useEffect(() => {
        alive.current = true
        apiJson('/state')
          .then((payload) => {
            if (!alive.current) return
            setAgents(payload.agents || [])
            setActiveId(payload.activeId || '')
            setConfig(payload.config || config)
            setModels(payload.models || [])
            setArchive(payload.archive || [])
            setTrainingCount(payload.trainingCount || 0)
            if (payload.session) setSessionId(payload.session.id)
            if (payload.activeId) {
              loaded.current.add(payload.activeId)
              setThreads((previous) => ({ ...previous, [payload.activeId]: payload.messages || [] }))
            }
            setReady(true)
            /* 模型清单是后台刷新的，首屏拿到的是旧缓存，这里补一次真实清单 */
            if (payload.config && payload.config.hasKey) {
              apiJson('/models')
                .then((result) => {
                  if (!alive.current) return
                  setModels(result.models || [])
                  if (result.defaultModel) {
                    setConfig((previous) => ({ ...previous, defaultModel: result.defaultModel }))
                  }
                })
                .catch(() => undefined)
            }
          })
          .catch((problem) => {
            if (!alive.current) return
            setFatal(String(problem && problem.message ? problem.message : problem))
            setReady(true)
          })
        return () => {
          alive.current = false
          clearTimeout(toastTimer.current)
        }
      }, [])

      const agentsRef = useRef(agents)
      agentsRef.current = agents

      const selectAgent = useCallback(
        async (id) => {
          setEditingId('')
          setSettingsOpen(false)
          exportToken.current = 0
          setExportState({ open: false, phase: 'idle', agentId: '', text: '', origin: '', error: '', path: '' })
          setViewing(null)
          setActiveId(id)
          try {
            const payload = await apiJson('/agents/activate', { id })
            setAgents(payload.agents || [])
            setThreads((previous) => ({ ...previous, [id]: payload.messages || [] }))
            setArchive(payload.archive || [])
            setTrainingCount(payload.trainingCount || 0)
            if (payload.session) setSessionId(payload.session.id)
          } catch (problem) {
            say(String(problem && problem.message ? problem.message : problem))
          }
        },
        [say],
      )

      const archiveSession = useCallback(async () => {
        if (activeId === '' || archiving) return
        setArchiving(true)
        try {
          const payload = await apiJson('/archive', { agentId: activeId })
          setArchive(payload.archive || [])
          setTrainingCount(payload.trainingCount || 0)
          setThreads((previous) => ({ ...previous, [activeId]: [] }))
          setDrafts((previous) => ({ ...previous, [activeId]: '' }))
          setErrors((previous) => {
            if (!(activeId in previous)) return previous
            const next = { ...previous }
            delete next[activeId]
            return next
          })
          setViewing(null)
          if (payload.session) setSessionId(payload.session.id)
          setExpandedId(activeId)
          say('已归档：' + (payload.archived ? payload.archived.title : ''))
        } catch (problem) {
          say(String(problem && problem.message ? problem.message : problem))
        } finally {
          setArchiving(false)
        }
      }, [activeId, archiving, say])

      const openArchived = useCallback(
        async (id) => {
          try {
            const payload = await apiJson('/session?id=' + encodeURIComponent(id))
            setViewing(payload.session)
          } catch (problem) {
            say(String(problem && problem.message ? problem.message : problem))
          }
        },
        [say],
      )

      const saveArchiveTitle = useCallback(async () => {
        const id = editingArchiveId
        const title = titleDraft.trim()
        if (id === '' || title === '') return
        setSavingTitle(true)
        try {
          const payload = await apiJson('/session/title', { id, title })
          setArchive(payload.archive || [])
          setViewing((previous) => (previous && previous.id === id ? Object.assign({}, previous, { title }) : previous))
          setEditingArchiveId('')
          say('标题已保存')
        } catch (problem) {
          say(String(problem && problem.message ? problem.message : problem))
        } finally {
          setSavingTitle(false)
        }
      }, [editingArchiveId, titleDraft, say])

      const send = useCallback(
        async (agentId, raw, options) => {
          const text = String(raw || '').trim()
          if (text === '' || agentId === '') return
          if (aborters.current.has(agentId)) return
          const silent = Boolean(options && options.silent)
          const optimisticId = 'tmp_u_' + Date.now()

          if (!silent) {
            const optimistic = { id: optimisticId, role: 'user', content: text, at: new Date().toISOString() }
            setThreads((previous) => {
              const current = previous[agentId] || []
              const next = current.concat([optimistic])
              /* 空白对话里的开场白，先落到界面上，和服务端落盘的历史保持一致 */
              if (current.length === 0) {
                const target = agentsRef.current.find((item) => item.id === agentId)
                if (target && String(target.opener || '').trim() !== '') {
                  next.unshift({
                    id: 'tmp_o_' + Date.now(),
                    role: 'assistant',
                    content: String(target.opener).trim(),
                    at: new Date().toISOString(),
                    opener: true,
                  })
                }
              }
              return { ...previous, [agentId]: next }
            })
          }
          setDrafts((previous) => ({ ...previous, [agentId]: '' }))
          setStreams((previous) => ({ ...previous, [agentId]: { text: '', reasoning: '' } }))
          setErrors((previous) => {
            if (!(agentId in previous)) return previous
            const next = { ...previous }
            delete next[agentId]
            return next
          })

          const controller = new AbortController()
          aborters.current.set(agentId, controller)

          let pending = ''
          let pendingReason = ''
          let frame = 0
          let lastPaint = 0

          const paint = () => {
            frame = 0
            lastPaint = Date.now()
            setStreams((previous) => {
              if (!previous[agentId]) return previous
              return { ...previous, [agentId]: { text: pending, reasoning: pendingReason } }
            })
          }

          const schedule = () => {
            if (frame) return
            frame = requestAnimationFrame(() => {
              frame = 0
              if (Date.now() - lastPaint < 55) {
                frame = requestAnimationFrame(paint)
                return
              }
              paint()
            })
          }

          const clearStream = () => {
            setStreams((previous) => {
              if (!(agentId in previous)) return previous
              const next = { ...previous }
              delete next[agentId]
              return next
            })
          }

          /* 整轮失败：撤掉乐观气泡，把文字还给输入框，别让人重打 */
          const rollback = () => {
            if (silent) return
            setThreads((previous) => ({
              ...previous,
              [agentId]: (previous[agentId] || []).filter((message) => message.id !== optimisticId),
            }))
            setDrafts((previous) => ({ ...previous, [agentId]: text }))
          }

          try {
            const response = await fetch(API + '/chat', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ agentId, content: text }),
              signal: controller.signal,
            })

            if (!response.ok) {
              const payload = await response.json().catch(() => ({}))
              throw new Error(payload.error || 'HTTP ' + response.status)
            }

            const reader = response.body.getReader()
            const decoder = new TextDecoder()
            let buffer = ''
            let failed = ''
            let finished = false

            for (;;) {
              const chunk = await reader.read()
              if (chunk.done) break
              buffer += decoder.decode(chunk.value, { stream: true })
              let index = buffer.indexOf('\n\n')
              while (index >= 0) {
                const block = buffer.slice(0, index)
                buffer = buffer.slice(index + 2)
                for (const line of block.split('\n')) {
                  const event = parseEvent(line)
                  if (!event) continue
                  if (event.type === 'delta') {
                    pending += event.text
                    schedule()
                  } else if (event.type === 'reason') {
                    pendingReason += event.text
                    schedule()
                  } else if (event.type === 'divider') {
                    setThreads((previous) => ({ ...previous, [agentId]: (previous[agentId] || []).concat([event.message]) }))
                  } else if (event.type === 'done') {
                    finished = true
                    if (frame) {
                      cancelAnimationFrame(frame)
                      frame = 0
                    }
                    setThreads((previous) => ({ ...previous, [agentId]: (previous[agentId] || []).concat([event.message]) }))
                    clearStream()
                  } else if (event.type === 'error') {
                    failed = String(event.error || '出错了')
                  }
                }
                index = buffer.indexOf('\n\n')
              }
              if (failed !== '') break
            }

            if (failed !== '') {
              clearStream()
              rollback()
              setErrors((previous) => ({ ...previous, [agentId]: failed }))
            } else if (!finished) {
              /* 流正常结束却没等到 done：回答不能凭空消失，留住半截并说明 */
              clearStream()
              if (pending.trim() !== '') {
                setThreads((previous) => ({
                  ...previous,
                  [agentId]: (previous[agentId] || []).concat([
                    { id: 'tmp_e_' + Date.now(), role: 'assistant', content: pending, at: new Date().toISOString(), stopped: true },
                  ]),
                }))
              }
              setErrors((previous) => ({ ...previous, [agentId]: '回答没写完就断了，可能没存上，重试一下' }))
            } else {
              clearStream()
            }
          } catch (problem) {
            if (frame) {
              cancelAnimationFrame(frame)
              frame = 0
            }
            const aborted = controller.signal.aborted || (problem && problem.name === 'AbortError')
            if (aborted) {
              clearStream()
              if (pending.trim() !== '') {
                setThreads((previous) => ({
                  ...previous,
                  [agentId]: (previous[agentId] || []).concat([
                    { id: 'tmp_s_' + Date.now(), role: 'assistant', content: pending, at: new Date().toISOString(), stopped: true },
                  ]),
                }))
              }
            } else {
              clearStream()
              rollback()
              setErrors((previous) => ({ ...previous, [agentId]: String(problem && problem.message ? problem.message : problem) }))
            }
          } finally {
            aborters.current.delete(agentId)
          }
        },
        [],
      )

      const stop = useCallback((agentId) => {
        const controller = aborters.current.get(agentId)
        if (controller) controller.abort()
      }, [])

      const retryLast = useCallback(() => {
        const list = threads[activeId] || []
        const lastUser = [...list].reverse().find((message) => message.role === 'user')
        if (lastUser) send(activeId, lastUser.content, { silent: true })
      }, [threads, activeId, send])

      const createAgent = useCallback(async () => {
        setSettingsOpen(false)
        try {
          const payload = await apiJson('/agents', {
            name: '新智能体',
            prompt: '',
            avatar: 'preset:' + Math.floor(Math.random() * AVATARS.length),
            model: '',
          })
          setAgents(payload.agents)
          setActiveId(payload.agent.id)
          setThreads((previous) => ({ ...previous, [payload.agent.id]: [] }))
          loaded.current.add(payload.agent.id)
          setEditingId(payload.agent.id)
        } catch (problem) {
          say(String(problem && problem.message ? problem.message : problem))
        }
      }, [say])

      const patchAgent = useCallback(
        async (id, patch) => {
          try {
            const payload = await apiJson('/agents/update', Object.assign({ id }, patch))
            setAgents(payload.agents)
          } catch (problem) {
            const message = String(problem && problem.message ? problem.message : problem)
            /* 智能体已经被删掉了，编辑器卸载时的兜底保存不用再报警 */
            if (message.includes('找不到这个智能体')) return
            say('没存上：' + message)
          }
        },
        [say],
      )

      const deleteAgent = useCallback(
        async (id) => {
          const controller = aborters.current.get(id)
          if (controller) controller.abort()
          aborters.current.delete(id)
          try {
            const payload = await apiJson('/agents/delete', { id })
            setAgents(payload.agents)
            setActiveId(payload.activeId || '')
            setEditingId('')
            loaded.current.delete(id)
            if (payload.activeId) {
              loaded.current.add(payload.activeId)
              setThreads((previous) => ({ ...previous, [payload.activeId]: payload.messages || [] }))
            }
          } catch (problem) {
            say(String(problem && problem.message ? problem.message : problem))
          }
        },
        [say],
      )

      const clearThread = useCallback(
        async (id) => {
          try {
            await apiJson('/thread/clear', { id })
            setThreads((previous) => ({ ...previous, [id]: [] }))
            say('这段对话清空了')
          } catch (problem) {
            say(String(problem && problem.message ? problem.message : problem))
          }
        },
        [say],
      )

      const saveConfig = useCallback(
        async (patch) => {
          const payload = await apiJson('/config', patch)
          setConfig(payload.config)
          setModels(payload.models || [])
          if (payload.notice) say(payload.notice)
          if (payload.vaultError) return payload
          setSettingsOpen(false)
          return payload
        },
        [say],
      )

      const saveNote = useCallback(
        async (id, note) => {
          try {
            const payload = await apiJson('/agents/update', { id, note })
            setAgents(payload.agents)
          } catch (problem) {
            say('复盘没存上：' + String(problem && problem.message ? problem.message : problem))
          }
        },
        [say],
      )

      const openExport = useCallback(async (agentId, sessionId) => {
        const token = Date.now() + Math.random()
        exportToken.current = token
        exportAgent.current = agentId
        exportSession.current = sessionId || ''
        setExportState({ open: true, phase: 'loading', agentId, sessionId: sessionId || '', text: '', origin: '', error: '', path: '' })
        try {
          const vault = await apiJson('/vault')
          if (exportToken.current !== token) return
          if (!vault.exists) {
            setExportState({
              open: true,
              phase: 'error',
              agentId,
              sessionId: sessionId || '',
              text: '',
              origin: '',
              error: '知识库目录不存在：' + vault.path + '（左栏齿轮 → 高级里改）',
              path: '',
            })
            return
          }
          const payload = await apiJson('/summarize', { agentId, sessionId: sessionId || '' })
          if (exportToken.current !== token) return
          const text = payload.text || ''
          setExportState({ open: true, phase: 'ready', agentId, sessionId: sessionId || '', text, origin: text, error: '', path: '' })
        } catch (problem) {
          if (exportToken.current !== token) return
          setExportState({
            open: true,
            phase: 'error',
            agentId,
            sessionId: sessionId || '',
            text: '',
            origin: '',
            error: String(problem && problem.message ? problem.message : problem),
            path: '',
          })
        }
      }, [])

      const closeExport = useCallback(() => {
        exportToken.current = 0
        setExportState({ open: false, phase: 'idle', agentId: '', text: '', origin: '', error: '', path: '' })
      }, [])

      const openExportFile = useCallback(
        async (filePath) => {
          const payload = await apiJson('/open', { path: filePath })
          if (payload.ok !== true) throw new Error(payload.error || '没能打开')
          say('已在 Obsidian 里打开')
        },
        [say],
      )

      const makeOpener = useCallback(async (agentId) => {
        const payload = await apiJson('/opener', { agentId })
        if (payload.ok !== true) throw new Error(payload.error || '没生成出来')
        setAgents((previous) =>
          previous.map((item) => (item.id === agentId ? Object.assign({}, item, { opener: payload.opener }) : item)),
        )
        return payload.opener
      }, [])

      const openNote = useCallback((agentId) => setNoteDialogId(agentId), [])
      const closeNote = useCallback(() => setNoteDialogId(''), [])

      const openEditor = useCallback(
        (agentId) => {
          selectAgent(agentId)
          setEditingId(agentId)
        },
        [selectAgent],
      )

      const saveExport = useCallback(
        async (text) => {
          const agentId = exportAgent.current
          if (!agentId) return
          setExportState((previous) => ({ ...previous, phase: 'saving', text, error: '' }))
          try {
            const payload = await apiJson('/export', {
              agentId,
              sessionId: exportSession.current,
              conclusion: text,
            })
            setExportState((previous) => ({ ...previous, phase: 'saved', text, path: payload.path, error: '' }))
          } catch (problem) {
            setExportState((previous) => ({
              ...previous,
              phase: 'ready',
              text,
              error: String(problem && problem.message ? problem.message : problem),
            }))
          }
        },
        [],
      )

      useEffect(() => {
        const onKey = (event) => {
          if (event.key === 'Escape') {
            if (noteDialogId !== '') {
              setNoteDialogId('')
              return
            }
            const controller = aborters.current.get(activeId)
            if (controller) controller.abort()
          }
          if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
            event.preventDefault()
            createAgent()
          }
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [activeId, createAgent, noteDialogId])

      const activeAgent = agents.find((agent) => agent.id === activeId) || null
      const editingAgent = agents.find((agent) => agent.id === editingId) || null
      const activeMessages = threads[activeId] || []
      const activeStream = streams[activeId] || null
      const activeDraft = drafts[activeId] || ''
      const activeError = errors[activeId] || ''
      const exportTarget = (() => {
        const target = agents.find((agent) => agent.id === exportState.agentId) || activeAgent
        if (!config.vaultPath) return '还没设置知识库位置（右上角齿轮 → 高级）'
        if (!target) return ''
        return config.vaultPath + '\\' + target.name + '的对话沉淀数据\\'
      })()
      const noteDialogAgent = agents.find((agent) => agent.id === noteDialogId) || null

      if (!ready) {
        return h('div', { className: 'aw-root' }, h('style', null, STYLE), h('div', { className: 'aw-booting' }, '正在打开工作台…'))
      }

      if (fatal !== '') {
        return h(
          'div',
          { className: 'aw-root' },
          h('style', null, STYLE),
          h('div', { className: 'aw-fatal' }, '读不到工作台数据：' + fatal + '。刷新页面再试一次。'),
        )
      }

      const list = agents.map((agent) => {
        const mine = archive.filter((item) => item.agentId === agent.id)
        const open = expandedId === agent.id
        return h(
          'div',
          { key: agent.id, className: 'aw-item-wrap' },
          h(
            'div',
            {
              className: 'aw-item',
              'data-active': agent.id === activeId ? 'true' : 'false',
              role: 'button',
              tabIndex: 0,
              title: '双击编辑设定',
              onClick: () => selectAgent(agent.id),
              onDoubleClick: () => openEditor(agent.id),
              onKeyDown: (event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  selectAgent(agent.id)
                }
              },
            },
            h(Avatar, { agent, size: 30 }),
            h(
              'span',
              { className: 'aw-item-text' },
              h('span', { className: 'aw-item-name' }, agent.name),
              h('span', { className: 'aw-item-sub' }, agent.subtitle || subtitleOf(agent)),
            ),
            streams[agent.id] ? h('span', { className: 'aw-dot', title: '正在回答' }) : null,
            h(
              'button',
              {
                type: 'button',
                className: 'aw-item-count',
                title: mine.length === 0 ? '还没有练习记录' : '看这个教练的 ' + mine.length + ' 次练习',
                'aria-expanded': open ? 'true' : 'false',
                onClick: (event) => {
                  event.stopPropagation()
                  setExpandedId(open ? '' : agent.id)
                },
              },
              h('span', { className: 'aw-item-count-label' }, '刻意练习次数'),
              h('span', { className: 'aw-item-count-value' }, String(mine.length) + ' 次'),
              h(Icon, { name: open ? 'chevron-up' : 'chevron-down', size: 11 }),
            ),
          ),
          open
            ? h(
                'div',
                { className: 'aw-item-archive' },
                mine.length === 0
                  ? h('div', { className: 'aw-archive-empty' }, '还没有练习记录。聊完点右上角「归档」。')
                  : mine.map((item) =>
                      editingArchiveId === item.id
                        ? h(
                            'div',
                            { key: item.id, className: 'aw-archive-edit' },
                            h('input', {
                              className: 'aw-input-line',
                              value: titleDraft,
                              maxLength: 60,
                              autoFocus: true,
                              placeholder: '给它起个更好认的标题',
                              onChange: (event) => setTitleDraft(event.target.value),
                              onKeyDown: (event) => {
                                if (event.key === 'Enter') {
                                  event.preventDefault()
                                  saveArchiveTitle()
                                }
                                if (event.key === 'Escape') {
                                  event.preventDefault()
                                  setEditingArchiveId('')
                                }
                              },
                            }),
                            h(
                              'div',
                              { className: 'aw-archive-edit-foot' },
                              h(
                                'button',
                                {
                                  type: 'button',
                                  className: 'aw-btn primary',
                                  disabled: savingTitle || titleDraft.trim() === '',
                                  onClick: saveArchiveTitle,
                                },
                                savingTitle ? '保存中…' : '保存',
                              ),
                              h('button', { type: 'button', className: 'aw-btn', onClick: () => setEditingArchiveId('') }, '取消'),
                            ),
                          )
                        : h(
                            'div',
                            {
                              key: item.id,
                              className: 'aw-archive-item',
                              'data-active': viewing && viewing.id === item.id ? 'true' : 'false',
                            },
                            h(
                              'button',
                              { type: 'button', className: 'aw-archive-open', onClick: () => openArchived(item.id) },
                              h('span', { className: 'aw-archive-item-title' }, item.title),
                              h('span', { className: 'aw-archive-item-sub' }, shortDate(item.at) + ' · ' + item.count + ' 条'),
                            ),
                            h(
                              'button',
                              {
                                type: 'button',
                                className: 'aw-archive-editbtn',
                                title: '改标题',
                                onClick: () => {
                                  setEditingArchiveId(item.id)
                                  setTitleDraft(item.title)
                                },
                              },
                              h(Icon, { name: 'pencil', size: 12 }),
                            ),
                          ),
                    ),
              )
            : null,
        )
      })

      let right = null
      if (viewing) {
        right = h(ArchivePane, {
          session: viewing,
          onBack: () => setViewing(null),
          onExport: () => openExport(viewing.agentId, viewing.id),
        })
      } else if (settingsOpen) {
        right = h(Settings, { config, models, onSave: saveConfig, onClose: () => setSettingsOpen(false) })
      } else if (!config.hasKey) {
        right = h(Settings, { config, models, onSave: saveConfig })
      } else if (agents.length === 0) {
        right = h(
          'div',
          { className: 'aw-empty' },
          h('div', { className: 'aw-empty-title' }, '还没有智能体'),
          h('div', { className: 'aw-empty-note' }, '给一段提示词，它就成一个人。左边可以一直加。'),
          h('button', { type: 'button', className: 'aw-btn primary', onClick: createAgent }, '分装第一个智能体'),
        )
      } else if (activeAgent) {
        right = h(ChatPane, {
          key: activeAgent.id,
          agent: activeAgent,
          messages: activeMessages,
          stream: activeStream,
          error: activeError,
          defaultModel: config.defaultModel,
          draft: activeDraft,
          models,
          onDraft: (value) => setDrafts((previous) => ({ ...previous, [activeId]: value })),
          onSend: () => send(activeId, activeDraft),
          onStop: () => stop(activeId),
          onRetry: retryLast,
          onClear: () => clearThread(activeId),
          onEdit: () => setEditingId(activeId),
          onArchive: archiveSession,
          archiving,
          onExport: (agentId) => openExport(agentId, sessionId),
        })
      } else {
        right = h(
          'div',
          { className: 'aw-empty' },
          h('div', { className: 'aw-empty-title' }, '选一个智能体'),
          h('div', { className: 'aw-empty-note' }, '或者新建一个。'),
        )
      }

      return h(
        'div',
        { className: 'aw-root' },
        h('style', null, STYLE),
        h(
          'div',
          { className: 'aw-rail' },
          h(
            'div',
            { className: 'aw-rail-head' },
            h('span', { className: 'aw-rail-title' }, '智能体'),
            h('span', { className: 'aw-count' }, String(agents.length)),
            h('button', { type: 'button', className: 'aw-iconbtn', title: '设置', onClick: () => setSettingsOpen(true) }, h(Icon, { name: 'gear', size: 15 })),
          ),
          editingAgent
            ? h(Editor, {
                key: editingAgent.id,
                agent: editingAgent,
                models,
                defaultModel: config.defaultModel,
                onPatch: patchAgent,
                onDone: () => setEditingId(''),
                onDelete: deleteAgent,
                onOpenNote: openNote,
                onMakeOpener: makeOpener,
              })
            : h(
                'div',
                { className: 'aw-rail-body' },
                h('div', { className: 'aw-rail-list' }, list),
              ),
          editingAgent
            ? null
            : h(
                'button',
                { type: 'button', className: 'aw-new', onClick: createAgent, title: 'Ctrl+K' },
                h(Icon, { name: 'plus', size: 14 }),
                '新建智能体',
              ),
        ),
        right,
        exportState.open
          ? h(ExportDialog, {
              state: exportState,
              target: exportTarget,
              onClose: closeExport,
              onRegen: () => openExport(exportState.agentId),
              onSave: saveExport,
              onText: (value) => setExportState((previous) => ({ ...previous, text: value })),
              onOpen: openExportFile,
            })
          : null,
        noteDialogAgent
          ? h(NoteDialog, { agent: noteDialogAgent, onNote: saveNote, onClose: closeNote })
          : null,
        toast === '' ? null : h('div', { className: 'aw-toast' }, toast),
      )
    }

    /* 仅当外部显式打开开关时暴露内部组件，用于无浏览器环境的渲染自检；正常运行不挂任何全局 */
    if (typeof globalThis !== 'undefined' && globalThis.__AW_TEST_HOOK__ === true) {
      globalThis.__AW_INTERNAL__ = { Workbench, ChatPane, ArchivePane, Editor, Settings, Message, Markdown, Composer, ExportDialog, NoteDialog }
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        const Bound = (props) => h(Guard, null, h(Workbench, props))
        ctx.slots.inject('sidebar.panellist', () =>
          ctx.slots.register(
            { name: 'sidebar.panellist', id: 'agent-workbench', order: 31, label: () => '刻意练习工作台' },
            (props) => h(PanelIcon, props),
          ),
        )
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: 'agent-workbench' }, Bound))
      },
    }

    function PanelIcon(props) {
      const size = props && typeof props.size === 'number' ? props.size : 20
      const active = props && props.active
      return h(
        'svg',
        { viewBox: '0 0 64 64', width: size, height: size, 'aria-hidden': true, style: { display: 'block' } },
        h('rect', { x: 2, y: 2, width: 60, height: 60, rx: 15, fill: 'currentColor', opacity: active ? 0.16 : 0.08 }),
        h('rect', { x: 14, y: 30, width: 28, height: 17, rx: 5, fill: 'currentColor', opacity: 0.3 }),
        h('rect', { x: 18, y: 22, width: 28, height: 17, rx: 5, fill: 'currentColor', opacity: 0.52 }),
        h('rect', { x: 22, y: 14, width: 28, height: 17, rx: 5, fill: 'currentColor', opacity: 0.82 }),
      )
    }
  },
})
