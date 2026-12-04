
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /app

COPY PrismPages.Api.csproj ./
RUN dotnet restore

COPY . ./
RUN dotnet publish PrismPages.Api.csproj -c Release -o /app/publish

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app

COPY --from=build /app/publish .

ENV ASPNETCORE_URLS=http://+:10000
EXPOSE 10000

ENTRYPOINT ["dotnet", "PrismPages.Api.dll"]
