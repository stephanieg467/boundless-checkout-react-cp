import typescript from '@rollup/plugin-typescript';
import css from 'rollup-plugin-import-css';
import {nodeResolve} from '@rollup/plugin-node-resolve';
import commonjs from '@rollup/plugin-commonjs';
import {babel} from '@rollup/plugin-babel';
import terser from '@rollup/plugin-terser';
import json from '@rollup/plugin-json';

export default {
	external: ['@emotion/react', '@emotion/styled', /^@tanstack\/react-query(?:\/|$)/, 'react', 'react-dom', 'react/jsx-runtime', 'react-dom/client'],
	input: 'src/index.ts',
	plugins: [
		json(),
		nodeResolve({
			extensions: ['.ts', '.tsx', '.mjs', '.js', '.json', '.node', '.css'],
		}),
		typescript({
			tsconfig: './tsconfig.json',
			declarationDir: 'dist',
			include: ["src/**/*"],
			exclude: ["src/**/*.test.*", "src/__tests__/**", "src/setupTests.ts"],
		}),
		commonjs(),
		babel({
			babelHelpers: 'bundled',
			exclude: 'node_modules/**',
			extensions: ['.js', '.jsx', '.ts', '.tsx']
		}),
		css({output: 'index.css'}),
		terser()
	],
	output: [
		{
			dir: 'dist',
			entryFileNames: 'index.js',
			chunkFileNames: 'chunks/[name]-[hash].js',
			format: 'cjs',
			sourcemap: true,
		},
		{
			dir: 'dist',
			entryFileNames: 'index.esm.js',
			chunkFileNames: 'chunks/[name]-[hash].esm.js',
			format: 'esm',
			sourcemap: true,
		},
	]
};