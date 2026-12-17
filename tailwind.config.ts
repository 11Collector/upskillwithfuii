import type { Config } from "tailwindcss";
import typography from "@tailwindcss/typography";

const config: Config = {
  content: [
    "./src/**/*.{js,ts,jsx,tsx,mdx}", // ท่าไม้ตาย สแกนหาคลาสทุกไฟล์ใน src
  ],
  theme: {
    extend: {},
  },
  plugins: [typography],
};
export default config;
