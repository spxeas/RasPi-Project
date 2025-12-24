import ky from "ky";

// 配置 API 客戶端
const client = ky.extend({
    // 交通燈伺服器地址 - 外網優先，內網備用
    prefixUrl: "http://175.182.132.215:3002/",

    headers: {
      'Content-Type': 'application/json',
    },
    timeout: 5000, // 5秒超時
});

export default client;
