# --- build -------------------------------------------------------------------
FROM mcr.microsoft.com/dotnet/sdk:8.0 AS build
WORKDIR /src

COPY Sanad.Api/Sanad.Api.csproj Sanad.Api/
RUN dotnet restore Sanad.Api/Sanad.Api.csproj

COPY Sanad.Api/ Sanad.Api/
RUN dotnet publish Sanad.Api/Sanad.Api.csproj -c Release -o /app --no-restore

# --- runtime -----------------------------------------------------------------
FROM mcr.microsoft.com/dotnet/aspnet:8.0 AS runtime
WORKDIR /app
COPY --from=build /app .

ENV ASPNETCORE_ENVIRONMENT=Production
ENV DOTNET_RUNNING_IN_CONTAINER=true
# Render (and most free hosts) inject PORT; the app binds to it in Program.cs.
EXPOSE 8080

ENTRYPOINT ["dotnet", "Sanad.Api.dll"]
