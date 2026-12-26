module.exports = {
    devServer: require("./dev-server-config.cjs"),
    jest: {
        configure: (jestConfig) => {
            // CRA's Jest resolver predates the package exports used by Ant Design 6 and React Router 7.
            jestConfig.moduleNameMapper = {
                ...jestConfig.moduleNameMapper,
                '^@rc-component/picker/(locale|generate)/(.*)$': '<rootDir>/node_modules/@rc-component/picker/lib/$1/$2',
                '^@ant-design/colors/es/(.*)$': '<rootDir>/node_modules/@ant-design/colors/lib/$1',
                '^react-router/dom$': '<rootDir>/node_modules/react-router/dist/development/dom-export.js',
                '^marked$': '<rootDir>/node_modules/marked/lib/marked.umd.js',
            };
            return jestConfig;
        },
    },
    webpack: {
        configure: (webpackConfig) => {
            if (webpackConfig.mode === "production") {
                webpackConfig.entry = {
                    main: webpackConfig.entry,
                    "offline-writer": require.resolve("./src/offline/writer.ts"),
                };
                const html = webpackConfig.plugins.find(plugin => plugin.constructor.name === "HtmlWebpackPlugin");
                html.options.excludeChunks = ["offline-writer"];
            }
            webpackConfig.module.rules.find((rule) => rule.oneOf).oneOf.unshift({
                test: /\.md$/i,
                type: 'asset/source',
            });
            webpackConfig.optimization.splitChunks = {
                chunks: 'all',
                maxSize: 2500000,
                cacheGroups: {
                    vendor: {
                        test: /[\\/]node_modules[\\/](react|react-dom|antd|react-router|react-router-dom|styled-components|@ant-design\/cssinjs)[\\/]/,
                        name: 'vendor',
                        chunks: 'all',
                    },
                },
            };
            webpackConfig.output = {
                ...webpackConfig.output,
                filename: 'static/js/[name].[contenthash:8].js',
                chunkFilename: 'static/js/[name].[contenthash:8].chunk.js',
            };
            return webpackConfig;
        },
    },
};
