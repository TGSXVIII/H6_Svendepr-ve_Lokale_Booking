FROM nginx:alpine

COPY Frontend/HTML/ /usr/share/nginx/html/
COPY Frontend/CSS/ /usr/share/nginx/html/CSS/
COPY Frontend/JavaScript/ /usr/share/nginx/html/JavaScript/
COPY Utilities/Images/ /usr/share/nginx/html/Utilities/Images/

COPY nginx/default.conf /etc/nginx/conf.d/default.conf

EXPOSE 80
