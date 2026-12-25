// XR Build control panel Apps page: plain ES modules, no build step. Each module owns one area of the page; this file
// runs their set-up in the order the page needs.
import { init as init_core } from '../features/apps/core.js';
import { init as init_api } from '../features/apps/api.js';
import { init as init_loading } from '../features/apps/loading.js';
import { init as init_projects_list } from '../features/apps/projects-list.js';
import { init as init_sections } from '../features/apps/sections.js';
import { init as init_menus } from '../features/apps/menus.js';
import { init as init_detail } from '../features/apps/detail.js';
import { init as init_run_params } from '../features/apps/run-params.js';
import { init as init_workflow } from '../features/apps/workflow.js';
import { init as init_host_run } from '../features/apps/host-run.js';
import { init as init_debug } from '../features/apps/debug.js';
import { init as init_icon_studio } from '../features/apps/icon-studio.js';
import { init as init_plugin_manager } from '../features/plugins/plugin-manager.js';
import { init as init_header } from '../features/apps/header.js';
import { init as init_live_events } from '../features/apps/live-events.js';

init_core();
init_api();
init_loading();
init_projects_list();
init_sections();
init_menus();
init_detail();
init_run_params();
init_workflow();
init_host_run();
init_debug();
init_icon_studio();
init_plugin_manager();
init_header();
await init_live_events();
