FROM node:24

RUN curl -fsSL grft.dev/get/gg | sh && dpkg -i gg.deb && rm gg.deb

WORKDIR /usr/app
COPY package.json index.js start.sh ./

EXPOSE 80
CMD ["./start.sh"]
