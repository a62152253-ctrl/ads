export interface PuterToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export const PUTER_CANVAS_TOOLS: PuterToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'get_canvas_state',
      description: 'Pobiera aktualny stan tablicy: współrzędne widoku, wolne miejsca, listę elementów z ID/typem/rozmiarem/tekstem oraz zaznaczenie.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Opcjonalny filtr tekstowy (nazwa, typ, shapeId).' },
          selectedOnly: { type: 'boolean', description: 'Zwróć tylko zaznaczone elementy.' },
          frameId: { type: 'string', description: 'Filtruj po ID ramki.' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'find_free_space',
      description: 'Znajduje bezkolizyjne współrzędne (x, y) dla nowego obiektu o zadanym rozmiarze względem sceny, widoku, zaznaczenia lub ramki.',
      parameters: {
        type: 'object',
        properties: {
          width: { type: 'number', description: 'Szerokość w pikselach świata.' },
          height: { type: 'number', description: 'Wysokość w pikselach świata.' },
          relation: {
            type: 'string',
            enum: ['viewport', 'right_of_scene', 'below_scene', 'right_of_selection', 'below_selection', 'inside_frame'],
          },
          anchorId: { type: 'string', description: 'Opcjonalne ID lub alias ref elementu bazowego.' },
          frameId: { type: 'string', description: 'ID ramki dla relation=inside_frame.' },
        },
        required: ['width', 'height'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_smart_blocks',
      description: 'Wyszukuje wśród wszystkich 100 Smart Bloków oraz 8 szablonów i zwraca ich ID, rozmiary i dostępne pola konfiguracji props.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Słowo kluczowe, np. gateway, auth, erd, chart, kubernetes.' },
          category: {
            type: 'string',
            enum: ['flow', 'architecture', 'erd', 'ui_saas', 'uml_c4', 'annotations', 'security_devops'],
          },
          includeTemplates: { type: 'boolean' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_shape',
      description: 'Tworzy dowolny kształt, dymek, krzywą łuku, tekst, notatkę, krok (step), spoiler (tape), cenzurę (redact), ramkę, obraz lub osadzony URL (embeddable). Obsługuje przypięcie step/redact/tape do wskazanego elementu targetId.',
      parameters: {
        type: 'object',
        properties: {
          type: {
            type: 'string',
            enum: ['rectangle', 'diamond', 'ellipse', 'triangle', 'polygon', 'star', 'arc', 'callout', 'custom', 'text', 'note', 'step', 'tape', 'redact', 'frame', 'embeddable', 'image'],
          },
          x: { type: 'number' },
          y: { type: 'number' },
          width: { type: 'number' },
          height: { type: 'number' },
          text: { type: 'string' },
          name: { type: 'string', description: 'Nazwa dla ramki (frame).' },
          url: { type: 'string', description: 'Adres URL dla embeddable (YouTube/strona) lub link.' },
          link: { type: 'string' },
          customKind: { type: 'string', enum: ['heart', 'cloud', 'callout', 'bolt', 'shield', 'hexagon', 'database', 'gear'] },
          customShape: { type: 'string', enum: ['heart', 'cloud', 'callout', 'bolt', 'shield', 'hexagon', 'database', 'gear'] },
          polygonSides: { type: 'number', description: 'Liczba boków wielokąta lub ramion gwiazdy (np. 3..12).' },
          starInnerRatio: { type: 'number', description: 'Wcięcie ramion gwiazdy (0.2..0.85).' },
          startAngle: { type: 'number', description: 'Kąt początkowy łuku (arc) w stopniach.' },
          endAngle: { type: 'number', description: 'Kąt końcowy łuku (arc) w stopniach.' },
          tailX: { type: 'number', description: 'Współrzędna X końca ogonka dymku callout względem elementu.' },
          tailY: { type: 'number', description: 'Współrzędna Y końca ogonka dymku callout względem elementu.' },
          stepPreset: { type: 'string', enum: ['number', 'check', 'cross', 'warn', 'star'] },
          stepValue: { type: 'string', description: 'Etykieta kroku (np. "1", "2", "OK").' },
          redactMode: { type: 'string', enum: ['pixelate', 'blur', 'solid'], description: 'Tryb maski cenzury (redact).' },
          revealed: { type: 'boolean', description: 'Czy spoiler (tape) jest odsłonięty (domyślnie false).' },
          cropShape: { type: 'string', enum: ['rect', 'rounded', 'circle', 'hex'] },
          rotationDeg: { type: 'number', description: 'Obrót w stopniach.' },
          targetId: { type: 'string', description: 'ID/ref istniejącego elementu: automatycznie przypina step w rogu, przykrywa redact/tape lub kieruje ogon callout na cel.' },
          corner: { type: 'string', enum: ['top-right', 'top-left', 'bottom-right', 'bottom-left'] },
          backgroundColor: { type: 'string' },
          strokeColor: { type: 'string' },
          fillStyle: { type: 'string', enum: ['none', 'hachure', 'cross-hatch', 'solid'] },
          strokeStyle: { type: 'string', enum: ['solid', 'dashed', 'dotted'] },
          strokeWidth: { type: 'number' },
          fontSize: { type: 'number' },
          opacity: { type: 'number' },
          roundness: { type: 'boolean' },
          cornerRadius: { type: 'number', description: 'Dokładny promień zaokrąglenia narożników (px).' },
          blendMode: { type: 'string', enum: ['source-over', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'soft-light'] },
          clipContent: { type: 'boolean', description: 'Czy ramka (frame) przycina dzieci wychodzące poza obrys.' },
          isMask: { type: 'boolean', description: 'Czy obiekt działa jako maska clipping kolejnych warstw w ramce/grupie.' },
          gradientStartColor: { type: 'string' },
          gradientEndColor: { type: 'string' },
          gradientAngleDeg: { type: 'number' },
          shadowColor: { type: 'string' },
          shadowBlur: { type: 'number' },
          softBlurPx: { type: 'number' },
          lineHeight: { type: 'number' },
          letterSpacing: { type: 'number' },
          frameId: { type: 'string' },
          html: { type: 'string', description: 'Opcjonalny własny kod HTML (tworzy custom element w trybie Code Edit od 0).' },
          css: { type: 'string', description: 'Opcjonalny kod CSS dla custom elementu (z parametrem html).' },
          saveAsCustomBlock: { type: 'string', description: 'Opcjonalna nazwa — zapisuje nowy custom element jako blok wielokrotnego użytku w katalogu.' },
          placement: {
            type: 'string',
            enum: ['viewport', 'right_of_scene', 'below_scene', 'right_of_selection', 'below_selection', 'inside_frame'],
          },
          anchorId: { type: 'string' },
          ref: { type: 'string', description: 'Krótki alias np. "n1" do późniejszego łączenia lub edycji.' },
        },
        required: ['type'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'draw_freehand_or_bezier',
      description: 'Rysuje dowolnym pędzlem odręcznym (pencil, pen, brush, marker zakreślacz, calligraphy, spray aerograf, freedraw) lub gładką krzywą beziera (bezier). Może rysować po jawnych punktach albo automatycznie zakreślać/podkreślać wskazany element (annotateTargetId + gestureKind).',
      parameters: {
        type: 'object',
        properties: {
          type: {
            type: 'string',
            enum: ['freedraw', 'pencil', 'pen', 'brush', 'marker', 'calligraphy', 'spray', 'bezier'],
          },
          points: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                x: { type: 'number' },
                y: { type: 'number' },
                pressure: { type: 'number' },
              },
              required: ['x', 'y'],
            },
          },
          closed: { type: 'boolean', description: 'Zamknięta pętla (dla bezier).' },
          annotateTargetId: { type: 'string', description: 'Opcjonalne ID/ref elementu do zakreślenia/podkreślenia.' },
          gestureKind: { type: 'string', enum: ['circle', 'underline', 'strike', 'bracket_right'] },
          strokeColor: { type: 'string' },
          backgroundColor: { type: 'string' },
          strokeWidth: { type: 'number' },
          opacity: { type: 'number' },
          roughness: { type: 'number' },
          frameId: { type: 'string' },
          ref: { type: 'string' },
        },
        required: ['type'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_smart_block',
      description: 'Umieszcza jeden ze 100 Smart Bloków (flow.*, arch.*, erd.*, ui.*, c4.*, ann.*, uml.*, ddd.*, sec.*) z konfiguracją props i bezkolizyjnym rozmieszczeniem.',
      parameters: {
        type: 'object',
        properties: {
          shapeId: { type: 'string', description: 'Np. arch.api_gateway, erd.users, ui.kpi_card, flow.decision.' },
          x: { type: 'number' },
          y: { type: 'number' },
          width: { type: 'number' },
          height: { type: 'number' },
          title: { type: 'string' },
          subtitle: { type: 'string' },
          props: { type: 'object', description: 'Dodatkowe właściwości specyficzne dla bloku (np. badge, status, columnsText).' },
          backgroundColor: { type: 'string' },
          strokeColor: { type: 'string' },
          frameId: { type: 'string' },
          html: { type: 'string', description: 'Opcjonalny własny kod HTML (tworzy custom element w trybie Code Edit od 0).' },
          css: { type: 'string', description: 'Opcjonalny kod CSS dla custom elementu (z parametrem html).' },
          saveAsCustomBlock: { type: 'string', description: 'Opcjonalna nazwa — zapisuje nowy custom element jako blok wielokrotnego użytku w katalogu.' },
          placement: {
            type: 'string',
            enum: ['viewport', 'right_of_scene', 'below_scene', 'right_of_selection', 'below_selection', 'inside_frame'],
          },
          anchorId: { type: 'string' },
          ref: { type: 'string', description: 'Alias np. "gw" do łączenia przez connect_elements.' },
        },
        required: ['shapeId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'insert_smart_template',
      description: 'Wstawia jeden z 8 gotowych szablonów diagramów Smart (np. tpl.saas_arch, tpl.auth_oauth, tpl.erd_saas, tpl.cicd_pipeline, tpl.rag_ai, tpl.event_orders, tpl.incident_flow, tpl.saas_wireframe).',
      parameters: {
        type: 'object',
        properties: {
          templateId: {
            type: 'string',
            enum: ['tpl.saas_arch', 'tpl.auth_oauth', 'tpl.erd_saas', 'tpl.cicd_pipeline', 'tpl.rag_ai', 'tpl.event_orders', 'tpl.incident_flow', 'tpl.saas_wireframe'],
          },
          x: { type: 'number' },
          y: { type: 'number' },
          placement: {
            type: 'string',
            enum: ['viewport', 'right_of_scene', 'below_scene', 'right_of_selection', 'below_selection'],
          },
        },
        required: ['templateId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_sticky_notes',
      description: 'Tworzy uporządkowaną siatkę kolorowych notatek (idea, task, risk, summary, question) opcjonalnie w ramce i połączonych strzałkami z wybranym elementem.',
      parameters: {
        type: 'object',
        properties: {
          boardTitle: { type: 'string' },
          notes: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                kind: { type: 'string', enum: ['idea', 'task', 'risk', 'summary', 'question'] },
                title: { type: 'string' },
                body: { type: 'string' },
              },
              required: ['title', 'body'],
            },
          },
          wrapInFrame: { type: 'boolean' },
          connectArrows: { type: 'boolean' },
          anchorId: { type: 'string' },
          placement: { type: 'string', enum: ['viewport', 'right_of_scene', 'below_scene', 'right_of_selection', 'below_selection'] },
          x: { type: 'number' },
          y: { type: 'number' },
        },
        required: ['notes'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'connect_elements',
      description: 'Łączy dwa elementy strzałką lub linią powiązaną z portami (przy przesunięciu elementów strzałka sama podąża). Akceptuje prawdziwe ID lub alias ref.',
      parameters: {
        type: 'object',
        properties: {
          fromId: { type: 'string' },
          toId: { type: 'string' },
          label: { type: 'string' },
          type: { type: 'string', enum: ['arrow', 'line'] },
          elbowed: { type: 'boolean', description: 'Łamana strzałka ortogonalna (domyślnie false).' },
          dashed: { type: 'boolean' },
          strokeColor: { type: 'string' },
          startArrowhead: { type: 'string', enum: ['none', 'arrow', 'triangle', 'dot', 'bar'] },
          endArrowhead: { type: 'string', enum: ['none', 'arrow', 'triangle', 'dot', 'bar'] },
        },
        required: ['fromId', 'toId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_elements',
      description: 'Modyfikuje istniejące elementy na tablicy (tekst, tytuł, pozycja x/y lub przesunięcie dx/dy, rozmiar, kolory, styl linii, blokada, smartProps). Przesunięcie automatycznie aktualizuje podpięte strzałki.',
      parameters: {
        type: 'object',
        properties: {
          updates: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string', description: 'ID elementu lub alias ref.' },
                x: { type: 'number' },
                y: { type: 'number' },
                dx: { type: 'number' },
                dy: { type: 'number' },
                width: { type: 'number' },
                height: { type: 'number' },
                text: { type: 'string' },
                name: { type: 'string' },
                backgroundColor: { type: 'string' },
                strokeColor: { type: 'string' },
                fillStyle: { type: 'string', enum: ['none', 'hachure', 'cross-hatch', 'solid'] },
                strokeStyle: { type: 'string', enum: ['solid', 'dashed', 'dotted'] },
                fontSize: { type: 'number' },
                opacity: { type: 'number' },
                cornerRadius: { type: 'number' },
                blendMode: { type: 'string', enum: ['source-over', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'soft-light'] },
                clipContent: { type: 'boolean' },
                isMask: { type: 'boolean' },
                lineHeight: { type: 'number' },
                letterSpacing: { type: 'number' },
                gradientStartColor: { type: 'string' },
                gradientEndColor: { type: 'string' },
                gradientAngleDeg: { type: 'number' },
                shadowColor: { type: 'string' },
                shadowBlur: { type: 'number' },
                softBlurPx: { type: 'number' },
                prototypeTargetFrameId: { type: 'string' },
                locked: { type: 'boolean' },
                frameId: { type: 'string' },
                smartProps: { type: 'object' },
              },
              required: ['id'],
            },
          },
        },
        required: ['updates'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_elements',
      description: 'Usuwa elementy z tablicy po ID, aliasie ref lub "selected" (aktualnie zaznaczone).',
      parameters: {
        type: 'object',
        properties: {
          ids: {
            type: 'array',
            items: { type: 'string' },
            description: 'Lista ID, aliasów ref lub ["selected"].',
          },
        },
        required: ['ids'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'set_element_frontend_code',
      description: 'Wchodzi w tryb Code Edit elementu i nadpisuje jego wygląd żywym kodem HTML + CSS (z opcjonalną zmianą rozmiaru i zapisem jako nowy blok w katalogu).',
      parameters: {
        type: 'object',
        properties: {
          elementId: { type: 'string', description: 'ID elementu lub alias ref.' },
          html: { type: 'string', description: 'Czysty kod HTML (bez tagów script).' },
          css: { type: 'string', description: 'Reguły CSS dla widżetu.' },
          width: { type: 'number', description: 'Opcjonalna nowa szerokość elementu (px).' },
          height: { type: 'number', description: 'Opcjonalna nowa wysokość elementu (px).' },
          title: { type: 'string', description: 'Opcjonalny nowy tytuł/tekst elementu.' },
          saveAsCustomBlock: { type: 'string', description: 'Opcjonalna nazwa — zapisuje komponent jako nowy blok w katalogu.' },
          enabled: { type: 'boolean' },
        },
        required: ['elementId', 'html'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'arrange_elements',
      description: 'Porządkuje układ grupy elementów: wyrównanie, równomierne rozłożenie, grupowanie, kolejność warstw (z-order) lub zamknięcie we wspólnej ramce.',
      parameters: {
        type: 'object',
        properties: {
          ids: {
            type: 'array',
            items: { type: 'string' },
            description: 'Opcjonalne ID/ref; gdy brak, używa zaznaczenia lub ostatnio dodanych elementów.',
          },
          align: { type: 'string', enum: ['left', 'centerX', 'right', 'top', 'centerY', 'bottom'] },
          distribute: { type: 'string', enum: ['horizontal', 'vertical'] },
          groupAction: { type: 'string', enum: ['group', 'ungroup'] },
          zOrder: { type: 'string', enum: ['front', 'back', 'forward', 'backward'] },
          wrapInFrameTitle: { type: 'string', description: 'Tworzy wspólną ramkę wokół podanych elementów.' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'import_mermaid',
      description: 'Konwertuje diagram w składni Mermaid (flowchart TD/LR, graph, subgraph, węzły, krawędzie) na gotowe kształty i strzałki na wolnym obszarze.',
      parameters: {
        type: 'object',
        properties: {
          code: { type: 'string', description: 'Kod diagramu Mermaid, np. flowchart LR\n  A[Klient] --> B[API].' },
          x: { type: 'number' },
          y: { type: 'number' },
          placement: { type: 'string', enum: ['viewport', 'right_of_scene', 'below_scene', 'right_of_selection', 'below_selection'] },
        },
        required: ['code'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'import_chart',
      description: 'Generuje na tablicy gotowy wykres (bar, line, pie, area, donut, radar, funnel, stacked_bar) z danych CSV/TSV.',
      parameters: {
        type: 'object',
        properties: {
          csv: { type: 'string', description: 'Dane z nagłówkiem, np. Miesiąc,Przychód\\nSty,120\\nLut,180' },
          kind: { type: 'string', enum: ['bar', 'line', 'pie', 'area', 'donut', 'radar', 'funnel', 'stacked_bar'] },
          x: { type: 'number' },
          y: { type: 'number' },
          placement: { type: 'string', enum: ['viewport', 'right_of_scene', 'below_scene', 'right_of_selection', 'below_selection'] },
        },
        required: ['csv', 'kind'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'control_viewport',
      description: 'Steruje kamerą, zaznaczeniem (w tym lasso/obszarem lub filtrem), motywem (light/dark) oraz aktywnym narzędziem w UI (wszystkie 41 narzędzi).',
      parameters: {
        type: 'object',
        properties: {
          cameraAction: { type: 'string', enum: ['fit_all', 'fit_selection', 'pan_to'] },
          x: { type: 'number' },
          y: { type: 'number' },
          zoom: { type: 'number' },
          selectIds: { type: 'array', items: { type: 'string' } },
          selectByFilter: {
            type: 'object',
            description: 'Zaznacza elementy spełniające kryteria (jak Lasso/Szukaj).',
            properties: {
              type: { type: 'string' },
              query: { type: 'string' },
              frameId: { type: 'string' },
              box: {
                type: 'object',
                properties: {
                  x: { type: 'number' },
                  y: { type: 'number' },
                  width: { type: 'number' },
                  height: { type: 'number' },
                },
              },
            },
          },
          theme: { type: 'string', enum: ['light', 'dark'] },
          activeTool: {
            type: 'string',
            description: 'Dowolny z 41 ToolId: select, lasso, hand, zoom, rectangle, diamond, ellipse, triangle, polygon, star, arc, callout, custom, arrow, connector, line, bezier, freedraw, pencil, pen, brush, marker, calligraphy, spray, text, image, crop, eraser, knife, frame, note, step, tape, redact, embeddable, eyedropper, painter, bucket, measure, screenshot, laser.',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'auto_layout_elements',
      description: 'Układa wybrane lub wszystkie elementy diagramu hierarchicznie (LR, TD, RL, BT, grid, tree) z odświeżeniem trasowania strzałek i ramek.',
      parameters: {
        type: 'object',
        properties: {
          ids: { type: 'array', items: { type: 'string' } },
          direction: { type: 'string', enum: ['LR', 'TD', 'RL', 'BT', 'grid', 'tree'] },
          gapX: { type: 'number' },
          gapY: { type: 'number' },
          resizeFrames: { type: 'boolean' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'apply_design_theme',
      description: 'Stosuje spójną paletę kolorystyczną i styl (np. indigo_pro, vercel_minimal, emerald_cloud, amber_aws, rose_security, cyber_dark, slate_wireframe, pastel_sticky) do wskazanych lub wszystkich elementów.',
      parameters: {
        type: 'object',
        properties: {
          themeId: { type: 'string' },
          ids: { type: 'array', items: { type: 'string' } },
        },
        required: ['themeId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'duplicate_elements',
      description: 'Duplikuje wybrane elementy z przesunięciem (dx, dy) lub jako siatkę rows x cols.',
      parameters: {
        type: 'object',
        properties: {
          ids: { type: 'array', items: { type: 'string' } },
          dx: { type: 'number' },
          dy: { type: 'number' },
          rows: { type: 'number' },
          cols: { type: 'number' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'morph_element',
      description: 'Zmienia typ kształtu istniejącego elementu (np. rectangle -> diamond, ellipse, triangle, callout) z zachowaniem pozycji i tekstu.',
      parameters: {
        type: 'object',
        properties: {
          elementId: { type: 'string' },
          targetType: { type: 'string', enum: ['rectangle', 'diamond', 'ellipse', 'triangle', 'polygon', 'star', 'callout'] },
        },
        required: ['elementId', 'targetType'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'audit_diagram_quality',
      description: 'Przeprowadza inspekcję wizualno-strukturalną tablicy (kolizje, przycięte napisy, kontrast WCAG, niepowiązane strzałki, przecięcia) i zwraca raport jakości.',
      parameters: {
        type: 'object',
        properties: {
          ids: { type: 'array', items: { type: 'string' } },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'fix_overlaps_and_routing',
      description: 'Automatycznie rozsuwa nakładające się elementy, naprawia dwukierunkowe powiązania i optymalizuje trasowanie strzałek z omijaniem przeszkód.',
      parameters: {
        type: 'object',
        properties: {
          minGap: { type: 'number' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'batch_create_diagram',
      description: 'Tworzy cały połączony diagram (węzły + krawędzie + opcjonalna ramka) w jednej operacji wsadowej na wolnym miejscu.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          wrapInFrame: { type: 'boolean' },
          direction: { type: 'string', enum: ['LR', 'TD', 'grid'] },
          placement: { type: 'string', enum: ['viewport', 'right_of_scene', 'below_scene', 'right_of_selection', 'below_selection'] },
          nodes: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                ref: { type: 'string' },
                shapeId: { type: 'string' },
                title: { type: 'string' },
                subtitle: { type: 'string' },
              },
              required: ['ref', 'title'],
            },
          },
          edges: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                from: { type: 'string' },
                to: { type: 'string' },
                label: { type: 'string' },
                dashed: { type: 'boolean' },
              },
              required: ['from', 'to'],
            },
          },
        },
        required: ['nodes'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'align_elements_smart',
      description: 'Wyrównuje wskazane elementy (lub zaznaczenie) do osi albo rozkłada równomiernie.',
      parameters: {
        type: 'object',
        properties: {
          ids: { type: 'array', items: { type: 'string' } },
          mode: {
            type: 'string',
            enum: ['left', 'center', 'right', 'top', 'middle', 'bottom', 'distribute_h', 'distribute_v', 'grid'],
          },
          columns: { type: 'number' },
          gap: { type: 'number' },
        },
        required: ['mode'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'group_into_frame',
      description: 'Otacza wskazane elementy nazwaną ramką (Frame) i przypisuje je jako dzieci ramki.',
      parameters: {
        type: 'object',
        properties: {
          ids: { type: 'array', items: { type: 'string' } },
          title: { type: 'string' },
          strokeColor: { type: 'string' },
          padding: { type: 'number' },
        },
        required: ['title'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_smart_grid',
      description: 'Tworzy uporządkowaną siatkę kart/bloków (np. Kanban, macierz funkcji, porównanie) w wolnym miejscu.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          columns: { type: 'number' },
          wrapInFrame: { type: 'boolean' },
          placement: { type: 'string', enum: ['viewport', 'right_of_scene', 'below_scene'] },
          cards: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                subtitle: { type: 'string' },
                shapeId: { type: 'string' },
              },
              required: ['title'],
            },
          },
        },
        required: ['cards'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'connect_sequence_chain',
      description: 'Łączy sekwencyjnie listę ID lub aliasów węzłów strzałkami z opcjonalnymi etykietami.',
      parameters: {
        type: 'object',
        properties: {
          nodeIds: { type: 'array', items: { type: 'string' } },
          labels: { type: 'array', items: { type: 'string' } },
          dashed: { type: 'boolean' },
          elbowed: { type: 'boolean' },
        },
        required: ['nodeIds'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'inspect_canvas_health',
      description: 'Przeprowadza bezinwazyjny audyt jakości, kontrastu, kolizji i topologii bieżącej sceny.',
      parameters: {
        type: 'object',
        properties: {},
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'convert_notes_to_diagram',
      description: 'Konwertuje istniejące karteczki (notatki) na tablicy na ustrukturyzowany, połączony diagram Smart.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          replaceNotes: { type: 'boolean' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'style_bucket_and_painter',
      description:
        'Pipeta, Malarz stylów i Wiadro farby: próbkuje styl z elementu, kopiuje styl z elementu źródłowego na docelowe albo wypełnia elementy wybranymi kolorami i parametrami stylu.',
      parameters: {
        type: 'object',
        properties: {
          mode: {
            type: 'string',
            enum: ['fill', 'copy_style', 'sample_palette'],
            description: 'fill = Wiadro; copy_style = Pipeta+Malarz; sample_palette = Pipeta (podgląd stylu)',
          },
          copyStyleFromId: { type: 'string', description: 'ID lub nazwa elementu źródłowego dla Pipety/Malarza' },
          ids: { type: 'array', items: { type: 'string' }, description: 'ID lub nazwy elementów docelowych' },
          targetId: { type: 'string', description: 'Alternatywnie pojedynczy cel' },
          backgroundColor: { type: 'string' },
          strokeColor: { type: 'string' },
          fillStyle: { type: 'string', enum: ['solid', 'hachure', 'cross-hatch', 'dots', 'none'] },
          strokeWidth: { type: 'number' },
          strokeStyle: { type: 'string', enum: ['solid', 'dashed', 'dotted'] },
          roughness: { type: 'number' },
          opacity: { type: 'number' },
          fontSize: { type: 'number' },
          fontFamily: { type: 'string', enum: ['hand', 'sans', 'mono', 'serif'] },
        },
        required: ['mode'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'knife_split_element',
      description:
        'Nożyczki: przecina wskazany element (kształt, wielokąt, Bezier, linię, strzałkę, obrys) wzdłuż odcinka (x1,y1)-(x2,y2) lub automatycznie poziomo/pionowo/ukośnie względem targetId.',
      parameters: {
        type: 'object',
        properties: {
          targetId: { type: 'string', description: 'ID lub etykieta elementu do przecięcia' },
          ids: { type: 'array', items: { type: 'string' }, description: 'Opcjonalna lista ID do przecięcia' },
          direction: {
            type: 'string',
            enum: ['horizontal', 'vertical', 'diagonal'],
            description: 'Kierunek automatycznego cięcia przez środek elementu (gdy nie podano x1..y2)',
          },
          x1: { type: 'number' },
          y1: { type: 'number' },
          x2: { type: 'number' },
          y2: { type: 'number' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'eraser_tool',
      description:
        'Gumka: usuwa elementy po ID/etykiecie, w prostokątnym obszarze (area) lub według filtra typów (np. same odręczne pociągnięcia marker/freedraw). Pomija elementy zablokowane.',
      parameters: {
        type: 'object',
        properties: {
          ids: { type: 'array', items: { type: 'string' } },
          targetId: { type: 'string' },
          area: {
            type: 'object',
            properties: {
              x: { type: 'number' },
              y: { type: 'number' },
              width: { type: 'number' },
              height: { type: 'number' },
            },
          },
          typeFilter: {
            type: 'array',
            items: { type: 'string' },
            description: 'Opcjonalny filtr typów, np. ["freedraw", "marker", "redact"]',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'measure_distance',
      description:
        'Miarka: mierzy dystans (środek-środek oraz krawędź-krawędź), kąt i kolizję między dwoma elementami lub punktami. Opcjonalnie rysuje na płótnie adnotację wymiaru (annotateOnCanvas=true).',
      parameters: {
        type: 'object',
        properties: {
          fromId: { type: 'string' },
          toId: { type: 'string' },
          x1: { type: 'number' },
          y1: { type: 'number' },
          x2: { type: 'number' },
          y2: { type: 'number' },
          annotateOnCanvas: { type: 'boolean' },
          strokeColor: { type: 'string' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'boolean_or_transform',
      description:
        'Operacje geometryczne i maski: łączenie/odejmowanie/część wspólna kształtów (boolean_*), obrót (rotate), lustro (flip_*), kadrowanie obrazu (set_crop_shape) oraz odsłanianie/zakrywanie Spoilera/Cenzury (toggle_reveal).',
      parameters: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            enum: [
              'boolean_union',
              'boolean_subtract',
              'boolean_intersect',
              'rotate',
              'flip_horizontal',
              'flip_vertical',
              'set_crop_shape',
              'toggle_reveal',
            ],
          },
          ids: { type: 'array', items: { type: 'string' } },
          targetId: { type: 'string' },
          rotationDeg: { type: 'number', description: 'Kąt obrotu w stopniach dla action="rotate"' },
          aroundGroupCenter: { type: 'boolean', description: 'Czy obracać wokół wspólnego środka grupy (domyślnie true)' },
          cropShape: { type: 'string', enum: ['none', 'rect', 'rounded', 'circle', 'diamond', 'hexagon'] },
          revealed: { type: 'boolean', description: 'Docelowy stan odkrycia dla Spoiler/Cenzura' },
        },
        required: ['action'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'figma_design_ops',
      description:
        'Operacje systemu designu 1:1 jak w Figmie: Auto-Layout na ramkach (horizontal/vertical/wrap + gap/padding), responsywne Constraints przy zmianie rozmiaru ramki, Komponenty Master ❖ i Instancje ◇ (tworzenie, wstawianie, synchronizacja, odłączanie), Maski warstw (isMask), Efekty/Gradienty/Cienie/Blend Modes, linki Prototypu (frameId) oraz Dev Mode (eksport CSS i SVG).',
      parameters: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            enum: [
              'set_auto_layout',
              'wrap_auto_layout',
              'set_constraints',
              'resize_frame_with_constraints',
              'create_component',
              'instantiate_component',
              'sync_components',
              'detach_component',
              'set_mask',
              'set_prototype_link',
              'apply_effects',
              'inspect_dev_code',
            ],
          },
          ids: { type: 'array', items: { type: 'string' } },
          targetId: { type: 'string', description: 'ID lub ref elementu/komponentu.' },
          frameId: { type: 'string', description: 'ID lub ref ramki (frame).' },
          targetFrameId: { type: 'string', description: 'Docelowa ramka przejścia dla prototypu.' },
          componentName: { type: 'string' },
          direction: { type: 'string', enum: ['none', 'horizontal', 'vertical', 'wrap'] },
          alignItems: { type: 'string', enum: ['start', 'center', 'end', 'stretch'] },
          gap: { type: 'number' },
          paddingX: { type: 'number' },
          paddingY: { type: 'number' },
          width: { type: 'number' },
          height: { type: 'number' },
          horizontalConstraint: { type: 'string', enum: ['left', 'right', 'left_right', 'center', 'scale'] },
          verticalConstraint: { type: 'string', enum: ['top', 'bottom', 'top_bottom', 'center', 'scale'] },
          isMask: { type: 'boolean' },
          cornerRadius: { type: 'number' },
          blendMode: { type: 'string', enum: ['source-over', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'soft-light'] },
          gradientStartColor: { type: 'string' },
          gradientEndColor: { type: 'string' },
          gradientAngleDeg: { type: 'number' },
          shadowColor: { type: 'string' },
          shadowBlur: { type: 'number' },
          softBlurPx: { type: 'number' },
          offsetX: { type: 'number' },
          offsetY: { type: 'number' },
          ref: { type: 'string' },
        },
        required: ['action'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'draw_svg_illustration',
      description:
        'Główne narzędzie do rysowania ilustracji, zwierząt (np. kot, pies), postaci, obiektów, scen, domków, samochodów i ikon wektorowych. Zamienia dowolny czysty kod <svg viewBox="0 0 260 260">...</svg> (ellipse, circle, rect, polygon, path, line) na spójnie pogrupowane, edytowalne kształty i gładkie krzywe Beziera na płótnie. NIGDY nie zastępuj rysunku chmurką z podpisem!',
      parameters: {
        type: 'object',
        properties: {
          svg: {
            type: 'string',
            description:
              'Kompletny kod SVG np. <svg viewBox="0 0 260 260">...</svg> z wieloma warstwami (tło/ciało, głowa, uszy, oczy z źrenicami, nos, pyszczek, detale) w kolorach hex.',
          },
          x: { type: 'number' },
          y: { type: 'number' },
          width: { type: 'number', description: 'Docelowa szerokość ilustracji w px (domyślnie 260, dla tła szersza)' },
          height: { type: 'number', description: 'Docelowa wysokość ilustracji w px (domyślnie 260)' },
          placement: {
            type: 'string',
            enum: ['viewport', 'right_of_scene', 'below_scene', 'right_of_selection', 'below_selection', 'inside_frame'],
          },
          layerPlacement: {
            type: 'string',
            enum: ['front', 'back'],
            description: 'back = umieść za istniejącymi elementami (np. tło, niebo, trawa, krajobraz za kotem); front = na wierzchu.',
          },
          roughness: { type: 'number', description: 'Domyślnie 0 (czyste wektory i gradienty)' },
          frameId: { type: 'string' },
          ref: { type: 'string' },
        },
        required: ['svg'],
      },
    },
  },
];
