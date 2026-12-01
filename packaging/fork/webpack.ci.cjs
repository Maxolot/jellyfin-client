// Keep the upstream production build while fitting smaller CI workers.
// TypeScript is checked explicitly by the quality job before this build.
const config = require('../../webpack.prod');
const MinimizerPlugin = require('minimizer-webpack-plugin');
// Preserve project-local dependency paths when worktrees share node_modules by symlink,
// so the upstream Babel include rules still match those dependencies.
config.resolve = { ...config.resolve, symlinks: false };
config.plugins = config.plugins.filter(plugin => plugin.constructor.name !== 'ForkTsCheckerWebpackPlugin');
// Released builds keep warnings and errors only: the upstream debug traces cost work on every page and one of them
// printed the stored session token.
const quiet = ['log', 'debug', 'info', 'dir', 'group', 'groupCollapsed', 'groupEnd', 'time', 'timeEnd', 'table', 'trace'].map(name => `console.${name}`);
config.optimization.minimizer = [new MinimizerPlugin({ parallel: false, minimizerOptions: { compress: { pure_funcs: quiet } } })];
module.exports = config;
