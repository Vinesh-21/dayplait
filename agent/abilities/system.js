'use strict';
const registry = require('../registry');

registry.register({
  name: 'list_abilities', page: null, access: 'read',
  description: 'List every ability that is on now, with its inputs. Abilities for a page that is switched off, or that need "Read and change" when Dayplait is read only, are not listed.',
  async handler(input, api) { return { abilities: registry.list(api.settings).map(registry.summary), humanOnly: registry.HUMAN_ONLY }; },
});

registry.register({
  name: 'get_status', page: null, access: 'read',
  description: "Today's date, the access level, which pages are on, the state of the data folder and when an agent last changed something.",
  async handler(input, api) {
    const s = api.settings;
    const lines = await api.invoke('agent_activity_list', { limit: 1 }).catch(() => []);
    let last = null; try { last = lines[0] ? JSON.parse(lines[0]).at : null; } catch (e) { last = null; }
    const st = await api.read((d, WD) => ({ today: WD.todayKey(), folder: 'ready' }));
    return {
      today: st.today, level: s.level,
      pages: Object.fromEntries(registry.PAGES.map((p) => [p, s.pages[p] !== false])),
      folder: st.folder, lastAgentChange: last,
    };
  },
});
