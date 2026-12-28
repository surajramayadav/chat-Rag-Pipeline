#build Stage
FROM maven:3.9.9-eclipse-temurin-21 AS build

# 2. Set Working Directory
WORKDIR /app

# 3. Copy Maven Configuration
COPY pom.xml .
COPY src ./src

# 3. INSTALLATION / BUILD
RUN mvn clean package -DskipTests

# Runtime base image
FROM eclipse-temurin:21-jre
WORKDIR /app

# Copy generated JAR
COPY --from=build /app/target/*.jar app.jar

# 4. EXECUTION / START COMMAND

EXPOSE 9091
ENTRYPOINT ["java", "-jar", "app.jar"]
