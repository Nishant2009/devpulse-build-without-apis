FROM python:3.13-bookworm

RUN curl -fsSL grft.dev/get/gg | sh && dpkg -i gg.deb && rm gg.deb

WORKDIR /usr/app
COPY . /usr/app/devpulse-engine/

EXPOSE 80
CMD ["gg", "--modules", "./devpulse-engine/"]
