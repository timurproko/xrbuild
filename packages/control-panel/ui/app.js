// XR Build control panel Apps page: plain ES modules, no build step. Each module owns one area of the page; this file
// runs their set-up in the order the page needs.
import { init as init_core } from './apps/core.js';
import { init as init_api } from './apps/api.js';
import { init as init_loading } from './apps/loading.js';
import { init as init_projects_list } from './apps/projects-list.js';
import { init as init_sections } from './apps/sections.js';
import { init as init_menus } from './apps/menus.js';
import { init as init_detail } from './apps/detail.js';
import { init as init_run_params } from './apps/run-params.js';
import { init as init_workflow } from './apps/workflow.js';
import { init as init_host_run } from './apps/host-run.js';
import { init as init_debug } from './apps/debug.js';
import { init as init_icon_studio } from './apps/icon-studio.js';
import { init as init_plugin_manager } from './apps/plugin-manager.js';
import { init as init_header } from './apps/header.js';
import { init as init_live_events } from './apps/live-events.js';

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
